import { clerkMiddleware } from "@clerk/express";
import { Prisma, PrismaClient, type MemberRole, type OrderStatus } from "@prisma/client";
import cors from "cors";
import { Decimal } from "decimal.js";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { env } from "./config.js";
import { clerkIsConfigured, getVerifiedAuth, requireAuth } from "./auth.js";
import { calculateOrderLine, calculateOrderTotals } from "./order-calculations.js";
import { hasPermission, type Action, type Resource } from "./permissions.js";
import { resolveTenant } from "./tenant.js";
import {
  businessSchema, customerSchema, orderSchema, paginationSchema, paymentSchema, productSchema, statusSchema,
} from "./schemas.js";
import type { AuthContext } from "./types.js";

export const prisma = new PrismaClient();

type AuthResolver = (req: Request) => AuthContext | null;
interface AppOptions {
  db?: PrismaClient;
  authResolver?: AuthResolver;
}

const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  DRAFT: ["PENDING", "CANCELLED"],
  PENDING: ["SUBMITTED", "CONFIRMED", "ON_HOLD", "CANCELLED", "REJECTED"],
  SUBMITTED: ["CONFIRMED", "APPROVED", "ON_HOLD", "CANCELLED", "REJECTED"],
  CONFIRMED: ["APPROVED", "PROCESSING", "ON_HOLD", "CANCELLED"],
  APPROVED: ["PROCESSING", "ON_HOLD", "CANCELLED"],
  PROCESSING: ["READY_FOR_DISPATCH", "SHIPPED", "ON_HOLD", "CANCELLED"],
  READY_FOR_DISPATCH: ["SHIPPED", "PARTIALLY_DELIVERED", "DELIVERED", "ON_HOLD"],
  SHIPPED: ["PARTIALLY_DELIVERED", "DELIVERED", "RETURNED"],
  PARTIALLY_DELIVERED: ["DELIVERED", "RETURNED"],
  DELIVERED: ["COMPLETED", "RETURNED"],
  COMPLETED: ["RETURNED"],
  ON_HOLD: ["PENDING", "SUBMITTED", "CONFIRMED", "APPROVED", "PROCESSING", "CANCELLED"],
  CANCELLED: [],
  REJECTED: [],
  RETURNED: [],
};

const asyncRoute = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { void fn(req, res, next).catch(next); };

function parseBody<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  return schema.parse(value);
}

export function createApp(options: AppOptions = {}) {
  const db = options.db ?? prisma;
  const authResolver = options.authResolver ?? getVerifiedAuth;
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true, methods: ["GET", "POST", "PATCH", "OPTIONS"] }));
  app.use(express.json({ limit: "1mb" }));
  app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));
  app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false }));

  if (options.authResolver) {
    app.use("/api", (req, res, next) => {
      const auth = authResolver(req);
      if (!auth) return res.status(401).json({ error: "Authentication and an active organization are required." });
      res.locals.auth = auth;
      next();
    });
  } else if (clerkIsConfigured()) {
    app.use("/api", clerkMiddleware());
    app.use("/api", requireAuth);
  } else {
    app.use("/api", (_req, res) => res.status(503).json({ error: "Authentication is not configured on this server." }));
  }

  const tenant = asyncRoute(async (req, res, next) => {
    const auth = res.locals.auth as AuthContext | undefined;
    if (!auth) return res.status(401).json({ error: "Authentication required." });
    const tenantContext = await resolveTenant(db, auth);
    if (!tenantContext) return res.status(403).json({ error: "No active business membership is linked to this organization and user." });
    req.tenant = tenantContext;
    next();
  });

  const permit = (resource: Resource, action: Action) =>
    (req: Request, res: Response, next: NextFunction): void => {
      if (!req.tenant || !hasPermission(req.tenant.role, resource, action)) {
        res.status(403).json({ error: "You do not have permission to perform this action." });
        return;
      }
      next();
    };

  app.post("/api/businesses/provision", asyncRoute(async (req, res) => {
    const auth = res.locals.auth as AuthContext;
    if (auth.organizationRole !== "org:admin") {
      return res.status(403).json({ error: "Only an organization administrator can provision its business workspace." });
    }
    const input = parseBody(businessSchema, req.body);
    const existing = await db.business.findUnique({ where: { clerkOrgId: auth.clerkOrgId } });
    if (existing) {
      const membership = await db.membership.findFirst({
        where: { businessId: existing.id, clerkUserId: auth.clerkUserId, active: true },
      });
      if (!membership) return res.status(403).json({ error: "This organization is already provisioned." });
      return res.status(200).json({ ...existing, role: membership.role });
    }
    const business = await db.business.create({
      data: {
        ...input,
        clerkOrgId: auth.clerkOrgId,
        industry: input.industry || null,
        phone: input.phone || null,
        taxId: input.taxId || null,
        address: input.address || null,
        state: input.state || null,
        city: input.city || null,
        postalCode: input.postalCode || null,
        memberships: { create: { clerkUserId: auth.clerkUserId, role: "OWNER" } },
      },
    });
    res.status(201).json({ ...business, role: "OWNER" });
  }));

  app.get("/api/businesses/current", asyncRoute(async (req, res) => {
    const auth = res.locals.auth as AuthContext;
    const business = await db.business.findUnique({ where: { clerkOrgId: auth.clerkOrgId } });
    if (!business || business.status !== "ACTIVE") {
      return res.status(403).json({ error: "No active ORDERO business is linked to this organization." });
    }
    const membership = await db.membership.findFirst({
      where: { businessId: business.id, clerkUserId: auth.clerkUserId, active: true },
    });
    if (!membership) return res.status(403).json({ error: "You are not an active member of this business." });
    if (!hasPermission(membership.role, "business", "view")) {
      return res.status(403).json({ error: "You do not have permission to view this business." });
    }
    res.json({ ...business, role: membership.role });
  }));

  app.get("/api/customers", tenant, permit("customers", "view"), asyncRoute(async (req, res) => {
    const { page, pageSize } = parseBody(paginationSchema, req.query);
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const where: Prisma.CustomerWhereInput = {
      businessId: req.tenant!.businessId,
      ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { company: { contains: search, mode: "insensitive" } }] } : {}),
    };
    const [items, total] = await db.$transaction([
      db.customer.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
      db.customer.count({ where }),
    ]);
    res.json({ items, page, pageSize, total });
  }));

  app.post("/api/customers", tenant, permit("customers", "create"), asyncRoute(async (req, res) => {
    const input = parseBody(customerSchema, req.body);
    const item = await db.customer.create({
      data: {
        businessId: req.tenant!.businessId,
        ...input,
        code: input.code || null, company: input.company || null, contactPerson: input.contactPerson || null,
        email: input.email || null, phone: input.phone || null, taxId: input.taxId || null,
        billingAddress: input.billingAddress || null, shippingAddress: input.shippingAddress || null,
        category: input.category || null, paymentTerms: input.paymentTerms || null, notes: input.notes || null,
      },
    });
    res.status(201).json(item);
  }));

  app.get("/api/products", tenant, permit("products", "view"), asyncRoute(async (req, res) => {
    const { page, pageSize } = parseBody(paginationSchema, req.query);
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const where: Prisma.ProductWhereInput = {
      businessId: req.tenant!.businessId,
      ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }] } : {}),
    };
    const [items, total] = await db.$transaction([
      db.product.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
      db.product.count({ where }),
    ]);
    res.json({ items, page, pageSize, total });
  }));

  app.post("/api/products", tenant, permit("products", "create"), asyncRoute(async (req, res) => {
    const input = parseBody(productSchema, req.body);
    const item = await db.product.create({
      data: {
        businessId: req.tenant!.businessId, ...input, sku: input.sku || null, description: input.description || null,
        hsnSac: input.hsnSac || null,
      },
    });
    res.status(201).json(item);
  }));

  app.get("/api/orders", tenant, permit("orders", "view"), asyncRoute(async (req, res) => {
    const { page, pageSize } = parseBody(paginationSchema, req.query);
    const rawStatus = req.query.status;
    if (rawStatus !== undefined && (typeof rawStatus !== "string" || !Object.hasOwn(transitions, rawStatus))) {
      return res.status(400).json({ error: "Invalid order status filter." });
    }
    const status = typeof rawStatus === "string" ? rawStatus : undefined;
    const where: Prisma.OrderWhereInput = {
      businessId: req.tenant!.businessId,
      ...(status && Object.hasOwn(transitions, status) ? { status: status as OrderStatus } : {}),
    };
    const [items, total] = await db.$transaction([
      db.order.findMany({
        where, include: { customer: { select: { id: true, name: true, company: true } }, items: true },
        orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      }),
      db.order.count({ where }),
    ]);
    res.json({ items, page, pageSize, total });
  }));

  app.post("/api/orders", tenant, permit("orders", "create"), asyncRoute(async (req, res) => {
    const input = parseBody(orderSchema, req.body);
    const businessId = req.tenant!.businessId;
    if (input.customerId) {
      const customer = await db.customer.findFirst({ where: { id: input.customerId, businessId, active: true } });
      if (!customer) return res.status(400).json({ error: "Customer is not available in this business." });
    }
    const productIds = input.items.flatMap((item) => item.productId ? [item.productId] : []);
    const products = productIds.length
      ? await db.product.findMany({ where: { id: { in: productIds }, businessId, active: true } })
      : [];
    if (products.length !== new Set(productIds).size) {
      return res.status(400).json({ error: "One or more products are unavailable in this business." });
    }
    const productById = new Map(products.map((product) => [product.id, product]));
    const lines = input.items.map((item) => {
      const product = item.productId ? productById.get(item.productId) : undefined;
      if (item.productId && !product) throw new Error("Product validation failed.");
      const unitPrice = product ? product.sellingPrice.toString() : item.unitPrice;
      if (!unitPrice) throw new Error("A unit price is required for custom order lines.");
      const taxPercent = product ? product.taxPercent.toString() : item.taxPercent ?? "0";
      const calculated = calculateOrderLine({ quantity: item.quantity, unitPrice, discountPercent: item.discountPercent, taxPercent });
      return { input: item, product, calculated, unitPrice, taxPercent };
    });
    const totals = calculateOrderTotals(lines.map((line) => line.calculated), input.shippingCharges, input.otherCharges);
    const order = await db.$transaction(async (tx) => {
      const sequence = await tx.business.update({
        where: { id: businessId }, data: { nextOrderSequence: { increment: 1 } }, select: { nextOrderSequence: true },
      });
      const orderNumber = input.orderNumber || `ORD-${String(sequence.nextOrderSequence).padStart(6, "0")}`;
      const created = await tx.order.create({
        data: {
          businessId, customerId: input.customerId ?? null, orderNumber, status: input.status,
          currency: (await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { currency: true } })).currency,
          subtotal: totals.subtotal, discountTotal: totals.discountTotal, taxTotal: totals.taxTotal,
          shippingCharges: totals.shippingCharges, otherCharges: totals.otherCharges, total: totals.total,
          billingAddress: input.billingAddress || null, shippingAddress: input.shippingAddress || null,
          expectedDelivery: input.expectedDelivery ? new Date(input.expectedDelivery) : null,
          customerNotes: input.customerNotes || null, internalNotes: input.internalNotes || null,
          terms: input.terms || null, createdBy: req.tenant!.clerkUserId,
          items: {
            create: lines.map(({ input: item, product, calculated, unitPrice, taxPercent }) => ({
              productId: product?.id ?? null, sku: product?.sku ?? item.sku ?? null,
              description: product?.name ?? item.description, unit: product?.unit ?? item.unit,
              quantity: calculated.quantity, unitPrice: new Decimal(unitPrice),
              discountPercent: calculated.discountPercent, discountAmount: calculated.discountAmount,
              taxPercent: new Decimal(taxPercent), taxAmount: calculated.taxAmount, lineTotal: calculated.lineTotal,
            })),
          },
          activities: { create: { actorId: req.tenant!.clerkUserId, action: "ORDER_CREATED", details: { status: input.status } } },
        },
        include: { items: true },
      });
      await tx.auditLog.create({
        data: { businessId, actorId: req.tenant!.clerkUserId, action: "ORDER_CREATED", entityType: "Order", entityId: created.id },
      });
      return created;
    });
    res.status(201).json(order);
  }));

  app.patch("/api/orders/:id/status", tenant, asyncRoute(async (req, res) => {
    const input = parseBody(statusSchema, req.body);
    const orderId = req.params.id;
    if (typeof orderId !== "string") return res.status(400).json({ error: "Invalid order identifier." });
    const current = await db.order.findFirst({ where: { id: orderId, businessId: req.tenant!.businessId } });
    if (!current) return res.status(404).json({ error: "Order not found." });
    const action: Action = input.status === "CANCELLED" ? "cancel" : ["APPROVED", "CONFIRMED"].includes(input.status) ? "approve" : "edit";
    if (!hasPermission(req.tenant!.role, "orders", action)) return res.status(403).json({ error: "You do not have permission to change this order." });
    if (!transitions[current.status].includes(input.status)) {
      return res.status(409).json({ error: `Cannot change order status from ${current.status} to ${input.status}.` });
    }
    const updated = await db.$transaction(async (tx) => {
      const order = await tx.order.update({ where: { id: current.id }, data: { status: input.status } });
      await tx.orderActivity.create({
        data: { orderId: current.id, actorId: req.tenant!.clerkUserId, action: "STATUS_CHANGED", details: { from: current.status, to: input.status } },
      });
      await tx.auditLog.create({
        data: { businessId: current.businessId, actorId: req.tenant!.clerkUserId, action: "ORDER_STATUS_CHANGED", entityType: "Order", entityId: current.id, details: { from: current.status, to: input.status } },
      });
      return order;
    });
    res.json(updated);
  }));

  app.post("/api/orders/:id/payments", tenant, permit("payments", "create"), asyncRoute(async (req, res) => {
    const input = parseBody(paymentSchema, req.body);
    const businessId = req.tenant!.businessId;
    const orderId = req.params.id;
    if (typeof orderId !== "string") return res.status(400).json({ error: "Invalid order identifier." });
    const payment = await db.$transaction(async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, businessId } });
      if (!order) return null;
      if (["CANCELLED", "REJECTED", "RETURNED"].includes(order.status)) {
        throw new PaymentAmountError("Payments cannot be recorded for cancelled, rejected, or returned orders.");
      }
      const amount = new Decimal(input.amount);
      const outstanding = order.total.minus(order.amountPaid);
      if (!amount.gt(0) || amount.gt(outstanding)) {
        throw new PaymentAmountError("Payment must be greater than zero and no more than the outstanding balance.");
      }
      const created = await tx.payment.create({
        data: {
          orderId: order.id, amount, method: input.method, reference: input.reference || null,
          receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(), recordedBy: req.tenant!.clerkUserId,
        },
      });
      await tx.order.update({ where: { id: order.id }, data: { amountPaid: { increment: amount } } });
      await tx.orderActivity.create({ data: { orderId: order.id, actorId: req.tenant!.clerkUserId, action: "PAYMENT_RECORDED", details: { amount: input.amount } } });
      await tx.auditLog.create({ data: { businessId, actorId: req.tenant!.clerkUserId, action: "PAYMENT_RECORDED", entityType: "Payment", entityId: created.id } });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!payment) return res.status(404).json({ error: "Order not found." });
    res.status(201).json(payment);
  }));

  app.get("/api/dashboard", tenant, permit("dashboard", "view"), asyncRoute(async (req, res) => {
    const businessId = req.tenant!.businessId;
    if ((req.query.from !== undefined && typeof req.query.from !== "string") || (req.query.to !== undefined && typeof req.query.to !== "string")) {
      return res.status(400).json({ error: "Invalid dashboard date range." });
    }
    const start = typeof req.query.from === "string" ? new Date(req.query.from) : new Date(new Date().setHours(0, 0, 0, 0));
    const end = typeof req.query.to === "string" ? new Date(req.query.to) : new Date();
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end) {
      return res.status(400).json({ error: "Invalid dashboard date range." });
    }
    const [counts, sales, outstanding, recentOrders] = await Promise.all([
      db.order.groupBy({ by: ["status"], where: { businessId }, _count: { _all: true } }),
      db.order.aggregate({ where: { businessId, createdAt: { gte: start, lte: end }, status: { notIn: ["CANCELLED", "REJECTED"] } }, _sum: { total: true }, _count: true }),
      db.order.aggregate({ where: { businessId, status: { notIn: ["CANCELLED", "REJECTED", "COMPLETED"] } }, _sum: { total: true, amountPaid: true } }),
      db.order.findMany({
        where: { businessId }, orderBy: { createdAt: "desc" }, take: 8,
        select: { id: true, orderNumber: true, status: true, total: true, currency: true, createdAt: true, customer: { select: { name: true } } },
      }),
    ]);
    res.json({
      ordersByStatus: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
      periodSales: sales._sum.total ?? new Decimal(0),
      periodOrderCount: sales._count,
      outstanding: (outstanding._sum.total ?? new Decimal(0)).minus(outstanding._sum.amountPaid ?? new Decimal(0)),
      recentOrders,
      period: { from: start.toISOString(), to: end.toISOString() },
    });
  }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: "Request validation failed.", details: err.issues.map(({ path, message }) => ({ path: path.join("."), message })) });
      return;
    }
    if (err instanceof PaymentAmountError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({ error: "A record with the same unique value already exists in this business." });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
      res.status(409).json({ error: "This record changed during the operation. Please retry the request." });
      return;
    }
    if (env.NODE_ENV !== "production") console.error(err);
    res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return app;
}

class PaymentAmountError extends Error {}
