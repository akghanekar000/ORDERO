# ORDERO

ORDERO is the foundation of a configurable, multi-tenant order-management SaaS. This initial implementation focuses on a secure connected path: Clerk-authenticated organization provisioning, tenant-scoped customers/products/orders/payments, server-calculated order totals, and an authenticated dashboard.

It is not yet a complete enterprise OMS or a claim of production readiness. See [Implementation status](#implementation-status) for the modules still to build.

## Stack

- React, TypeScript, Vite, Tailwind CSS
- Node.js, Express, TypeScript, Zod
- PostgreSQL (Supabase-compatible), Prisma ORM
- Clerk authentication and organizations

The application has no localStorage database, demo login, seeded business data, or simulated payment integration. Without Clerk configuration, the web app shows setup guidance and protected API routes return a configuration error.

## Local setup

Requirements: Node.js 20+ and npm. Create a PostgreSQL database and configure Clerk with organizations enabled. Supabase and Clerk offer free plans whose quotas, features, and availability can change; check their current pricing and limits before relying on them. Free hosting has no guaranteed uptime.

1. Copy `.env.example` to `.env` and set the variables described below.
2. Install dependencies: `npm install`.
3. Generate the Prisma client: `npm run db:generate`.
4. Create/apply a migration against your development database: `npm run db:migrate`.
5. Start both apps: `npm run dev`.

The Vite frontend is at `http://localhost:5173`, the API at `http://localhost:4000`, and `GET /health` checks API process health. Never run schema changes against a production database as part of local testing.

## Environment

| Variable | Used by | Description |
| --- | --- | --- |
| `DATABASE_URL` | API/Prisma | PostgreSQL connection URL. Prefer Supabase's pooled URL for runtime and configure SSL as required by the provider. |
| `DIRECT_URL` | Prisma migrations | Direct PostgreSQL URL when Supabase pooling is used. |
| `CLERK_SECRET_KEY` | API | Clerk server secret; never expose or commit it. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Web | Clerk publishable key; configure allowed origins and sign-in/up URLs in Clerk. |
| `VITE_API_URL` | Web | API origin, e.g. `http://localhost:4000`. |
| `API_PORT` | API | Optional port, defaults to `4000`. |
| `WEB_ORIGIN` | API | Allowed browser origin, defaults to `http://localhost:5173`. |
| `NODE_ENV` | API | `development`, `test`, or `production`. |

After signing in, create/select a Clerk organization. ORDERO provisions the selected organization as a business on the first dashboard visit. Clerk organization membership is verified from the signed session and matched to the local business membership before any tenant data is accessed. Detailed roles are stored in PostgreSQL.

## Deployment notes

- **Supabase:** Create a PostgreSQL project; set runtime and direct connection URLs. The API uses Prisma's database connection and tenant-qualified queries. Do not expose a database/service-role credential to the browser. RLS policies are not yet included; tenant isolation currently depends on verified Clerk organization claims plus backend membership checks and scoped queries.
- **Clerk:** Configure a Clerk application, enable organizations, and set the API secret and web publishable key. Use separate development and production applications/keys. Invitation and advanced role workflows are not implemented yet.
- **API:** Build with `npm run build --workspace @ordero/api`, then run `npm run start --workspace @ordero/api`. A Render free web service may be suitable if currently offered for your region/account; free instances may sleep, have resource limits, and are not an uptime guarantee. Set all API environment variables in the host.
- **Web:** Build with `npm run build --workspace @ordero/web`; deploy `apps/web/dist` to Vercel's free tier if available for your account. Set `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_URL` at build time and add the production origin to Clerk and API CORS configuration.
- **Migrations:** Run `npm run db:migrate:deploy` as a controlled release step with `DATABASE_URL` and `DIRECT_URL`. Do not run `prisma migrate dev` in production.

### Free-tier limits checked 2026-12-22

These are provider-published limits, not guarantees; re-check the linked terms before signup or deployment.

- [Supabase Free](https://supabase.com/pricing): 500 MB database, 5 GB egress, 1 GB file storage, up to 2 active projects, and projects pause after one week of inactivity. Database-only use is supported. Exceeding quotas or paused projects can interrupt service.
- [Clerk Hobby](https://clerk.com/pricing): up to 50,000 monthly retained users per app. Its B2B features currently include up to 100 monthly retained organizations per app and 20 members per organization; invitations and the built-in Admin/Member roles are included. Custom Clerk roles are a paid add-on, so ORDERO keeps its own role assignments in PostgreSQL.
- [Vercel Hobby](https://vercel.com/docs/plans/hobby): static/frontend hosting is free within included monthly limits (including 100 GB fast data transfer and 1 million CDN requests); exceeding a Hobby limit can pause the affected feature/account rather than provide unlimited service.
- [Render Free](https://render.com/docs/free): 512 MB per free web instance and 750 free instance-hours per workspace/month; a free web service spins down after 15 minutes idle and can take about a minute to restart. Free instances have ephemeral filesystems, and Render explicitly says not to use them for production applications. Outbound bandwidth/build overages can incur charges when a payment method is on file; without one, services/builds can be suspended. Do not attach a payment method or enable paid compute if maintaining the strict ₹0 budget.

Accordingly, Render Free is documented as a preview/development option only, not a production deployment for business-critical orders. Free quotas and service policies change, and no free plan provides a production uptime guarantee. Core development is open-source, but live authentication/database operation requires configured provider accounts and remains subject to their free-tier limits and interruptions.

## API outline

All `/api` endpoints require a valid Clerk session and active organization, except the health endpoint. JSON validation errors use HTTP 400; missing authentication is 401; missing/invalid organization membership is 403.

- `GET /api/businesses/current`, `POST /api/businesses/provision`
- `GET|POST /api/customers`
- `GET|POST /api/products`
- `GET|POST /api/orders`, `PATCH /api/orders/:id/status`
- `POST /api/orders/:id/payments`
- `GET /api/dashboard`

List endpoints are tenant-scoped and paginated. The initial API has a focused role-to-permission matrix; custom role administration, exports, and full audit event coverage remain future work.

## Quality checks

```sh
npm test
npm run typecheck
npm run build
npm run db:validate
```

Integration tests requiring PostgreSQL or Clerk credentials are not represented as having run unless those services are configured. The included automated tests cover deterministic financial calculations and permission/tenant guard behavior.

## Implementation status

Implemented: verified Clerk session middleware (when configured), organization-to-business provisioning, persistent membership records, business-scoped customer/product/order/payment APIs, backend order calculations, payment balance validation, order status transitions, basic dashboard aggregations, responsive authenticated UI, configuration documentation, and focused tests.

Not implemented yet: business profile editing/deactivation, invitation synchronization, custom roles/permission administration, suppliers, tax rule engine, currency-specific rounding (current order money totals round to two decimal places), quotations/invoices/PDFs, inventory/warehouses/shipments/returns, reports/exports, notifications/email, file storage, RLS policies, concurrency/integration testing against a live database, and comprehensive audit history. These must be completed and reviewed before describing the product as production-ready.
