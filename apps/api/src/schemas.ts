import { z } from "zod";

const text = (max = 200) => z.string().trim().max(max).optional();
const amount = z.string().trim().regex(/^\d{1,14}(\.\d{1,4})?$/, "Use a non-negative decimal with up to 4 decimal places.");
const percent = z.string().trim().regex(/^\d{1,3}(\.\d{1,4})?$/, "Use a percentage with up to 4 decimal places.")
  .refine((value) => Number(value) <= 100, "Percentage must not exceed 100.");
const quantity = amount.refine((value) => Number(value) > 0, "Quantity must be greater than zero.");

export const businessSchema = z.object({
  name: z.string().trim().min(2).max(160),
  businessType: z.string().trim().min(2).max(80),
  industry: text(100),
  ownerName: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254),
  phone: text(40),
  taxId: text(80),
  address: text(500),
  country: z.string().trim().min(2).max(80),
  state: text(100),
  city: text(100),
  postalCode: text(30),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code.").default("INR"),
  timeZone: z.string().trim().min(1).max(80).default("Asia/Kolkata"),
});

export const customerSchema = z.object({
  code: text(80),
  name: z.string().trim().min(1).max(160),
  company: text(160),
  contactPerson: text(160),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  phone: text(40),
  taxId: text(80),
  billingAddress: text(500),
  shippingAddress: text(500),
  category: text(80),
  creditLimit: amount.default("0"),
  paymentTerms: text(160),
  openingBalance: amount.default("0"),
  notes: text(2000),
});

export const productSchema = z.object({
  kind: z.enum(["PRODUCT", "SERVICE"]).default("PRODUCT"),
  sku: text(80),
  name: z.string().trim().min(1).max(160),
  description: text(2000),
  hsnSac: text(40),
  unit: z.string().trim().min(1).max(30).default("unit"),
  purchasePrice: amount.default("0"),
  sellingPrice: amount,
  taxPercent: percent.default("0"),
  trackInventory: z.boolean().default(false),
  stockQuantity: amount.default("0"),
  minStockLevel: amount.default("0"),
});

export const orderSchema = z.object({
  orderNumber: z.string().trim().min(1).max(80).optional(),
  customerId: z.string().cuid().nullable().optional(),
  status: z.enum(["DRAFT", "PENDING"]).default("PENDING"),
  items: z.array(z.object({
    productId: z.string().cuid().nullable().optional(),
    description: z.string().trim().min(1).max(500),
    sku: text(80),
    unit: z.string().trim().min(1).max(30).default("unit"),
    quantity,
    unitPrice: amount.optional(),
    discountPercent: percent.default("0"),
    taxPercent: percent.optional(),
  })).min(1).max(100),
  shippingCharges: amount.default("0"),
  otherCharges: amount.default("0"),
  billingAddress: text(500),
  shippingAddress: text(500),
  expectedDelivery: z.string().datetime().optional(),
  customerNotes: text(2000),
  internalNotes: text(2000),
  terms: text(4000),
});

export const statusSchema = z.object({
  status: z.enum([
    "PENDING", "SUBMITTED", "CONFIRMED", "APPROVED", "PROCESSING", "READY_FOR_DISPATCH",
    "SHIPPED", "PARTIALLY_DELIVERED", "DELIVERED", "COMPLETED", "ON_HOLD", "CANCELLED", "REJECTED", "RETURNED",
  ]),
});

export const paymentSchema = z.object({
  amount,
  method: z.enum(["CASH", "BANK_TRANSFER", "UPI", "CARD", "CHEQUE", "ONLINE", "CREDIT"]),
  reference: text(160),
  receivedAt: z.string().datetime().optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
