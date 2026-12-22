import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  OrganizationList, OrganizationSwitcher, SignIn, SignUp, UserButton,
  useAuth, useOrganization, useUser,
} from "@clerk/react";

type Business = { id: string; name: string; currency: string; businessType: string; role: string };
type Customer = { id: string; name: string; company?: string | null; email?: string | null; phone?: string | null };
type Product = { id: string; name: string; sku?: string | null; kind: string; sellingPrice: string; currency?: string };
type Order = {
  id: string; orderNumber: string; status: string; total: string; currency: string;
  createdAt: string; customer?: { name: string } | null; amountPaid?: string;
};
type Dashboard = {
  ordersByStatus: Record<string, number>;
  periodSales: string;
  periodOrderCount: number;
  outstanding: string;
  recentOrders: Order[];
};
type Page = "dashboard" | "orders" | "customers" | "products";
type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "http://localhost:4000";

async function request<T>(path: string, token: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init?.headers },
    });
    const payload = await response.json() as T | { error?: string; details?: { path: string; message: string }[] };
    if (!response.ok) {
      const body = payload as { error?: string; details?: { path: string; message: string }[] };
      return { ok: false, error: body.details?.map((issue) => `${issue.path}: ${issue.message}`).join(", ") || body.error || "Request failed." };
    }
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, error: "Could not connect to the API. Check that the backend is running and configured." };
  }
}

function SetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <div className="panel max-w-lg p-8">
        <div className="brand-mark mb-5">O</div>
        <p className="eyebrow">ORDERO CONFIGURATION</p>
        <h1 className="mt-2 text-2xl font-bold text-ink">Connect your Clerk application</h1>
        <p className="mt-3 leading-7 text-muted">Authentication is intentionally not simulated. Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> in the root environment file and restart the web app.</p>
        <p className="mt-4 text-sm text-muted">The backend also requires <code>CLERK_SECRET_KEY</code>, PostgreSQL, and a valid database migration.</p>
      </div>
    </div>
  );
}

export default function App() {
  if (!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) return <SetupNotice />;
  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <LoadingScreen label="Loading secure sign-in…" />;
  return isSignedIn ? <WorkspaceGate /> : <AuthScreen />;
}

function AuthScreen() {
  const [signup, setSignup] = useState(false);
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-5">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-panel md:grid-cols-2">
        <section className="hidden flex-col justify-between bg-[#1d2142] p-12 text-white md:flex">
          <div className="flex items-center gap-3"><div className="brand-mark">O</div><span className="font-bold tracking-wide">ORDERO</span></div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[.18em] text-indigo-300">A clearer way to operate</p>
            <h1 className="mt-5 text-4xl font-semibold leading-tight">Your orders.<br />One connected workspace.</h1>
            <p className="mt-5 max-w-sm leading-7 text-indigo-100/70">Manage customer relationships, products, orders, and recorded payments from one place.</p>
          </div>
          <p className="text-xs text-indigo-100/50">Secure access powered by Clerk</p>
        </section>
        <section className="p-6 sm:p-10 md:p-12">
          <div className="mb-8 flex items-center gap-3 md:hidden"><div className="brand-mark">O</div><span className="font-bold text-ink">ORDERO</span></div>
          <p className="eyebrow">{signup ? "GET STARTED" : "WELCOME BACK"}</p>
          <h2 className="mt-2 text-2xl font-bold text-ink">{signup ? "Create your account" : "Sign in to ORDERO"}</h2>
          <p className="mt-2 text-sm text-muted">{signup ? "Set up your business workspace after registration." : "Use your secure account to access your workspace."}</p>
          <div className="mt-7">
            {signup ? <SignUp routing="hash" signInUrl="#sign-in" /> : <SignIn routing="hash" signUpUrl="#sign-up" />}
          </div>
          <button className="mt-5 text-sm font-semibold text-brand hover:underline" onClick={() => setSignup(!signup)}>
            {signup ? "Already registered? Sign in" : "New to ORDERO? Create an account"}
          </button>
        </section>
      </div>
    </main>
  );
}

function WorkspaceGate() {
  const { organization, isLoaded } = useOrganization();
  const [business, setBusiness] = useState<Business | null>(null);
  const [needsProvision, setNeedsProvision] = useState(false);
  const [failure, setFailure] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const { getToken } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;
    if (!organization) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setFailure("");
    void (async () => {
      const token = await getToken();
      if (!token) {
        if (active) { setFailure("Your session token is unavailable. Please sign in again."); setLoading(false); }
        return;
      }
      const result = await request<Business>("/api/businesses/current", token);
      if (!active) return;
      if (result.ok) {
        setBusiness(result.data);
        setNeedsProvision(false);
      } else if (result.error.includes("No active ORDERO business")) {
        setNeedsProvision(true);
      } else {
        setFailure(result.error);
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [getToken, isLoaded, organization?.id, refresh]);

  if (!isLoaded || loading) return <LoadingScreen label="Loading your workspace…" />;
  if (!organization) {
    return (
      <main className="min-h-screen bg-canvas p-5 sm:p-10">
        <div className="mx-auto max-w-5xl">
          <BrandHeader />
          <div className="panel mt-8 p-6 sm:p-10">
            <p className="eyebrow">WORKSPACE</p>
            <h1 className="mt-2 text-2xl font-bold text-ink">Choose or create a business organization</h1>
            <p className="mt-2 text-muted">Your ORDERO data is isolated within the selected Clerk organization.</p>
            <div className="mt-8"><OrganizationList afterCreateOrganizationUrl="/" afterSelectOrganizationUrl="/" /></div>
          </div>
        </div>
      </main>
    );
  }
  if (failure) return <MessageScreen title="Workspace unavailable" message={failure} onRetry={() => setRefresh(refresh + 1)} />;
  if (needsProvision) return <BusinessSetup organizationName={organization.name} onComplete={(created) => { setBusiness(created); setNeedsProvision(false); }} />;
  if (!business) return <MessageScreen title="Workspace unavailable" message="Business profile could not be loaded." onRetry={() => setRefresh(refresh + 1)} />;
  return <DashboardApp business={business} />;
}

function BusinessSetup({ organizationName, onComplete }: { organizationName: string; onComplete: (business: Business) => void }) {
  const { getToken } = useAuth();
  const { user } = useUser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const token = await getToken();
    if (!token) { setError("Your session token is unavailable. Please sign in again."); setBusy(false); return; }
    const result = await request<Business>("/api/businesses/provision", token, {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"), businessType: form.get("businessType"), industry: form.get("industry") || undefined,
        ownerName: form.get("ownerName"), email: form.get("email"), phone: form.get("phone") || undefined,
        country: form.get("country"), city: form.get("city") || undefined,
        currency: form.get("currency"), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      }),
    });
    if (!result.ok) setError(result.error);
    else onComplete(result.data);
    setBusy(false);
  };
  return (
    <main className="min-h-screen bg-canvas p-5 sm:p-10">
      <div className="mx-auto max-w-3xl">
        <BrandHeader />
        <form className="panel mt-8 p-6 sm:p-10" onSubmit={(event) => void submit(event)}>
          <p className="eyebrow">FIRST-TIME SETUP</p>
          <h1 className="mt-2 text-2xl font-bold text-ink">Set up {organizationName}</h1>
          <p className="mt-2 text-sm text-muted">This creates the business record linked to your verified organization.</p>
          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            <Field label="Business name"><input name="name" required minLength={2} defaultValue={organizationName} /></Field>
            <Field label="Business type"><select name="businessType" required defaultValue=""><option value="" disabled>Select type</option>{["Retailer", "Wholesaler", "Manufacturer", "Distributor", "Supplier", "Service provider", "Other"].map((item) => <option key={item}>{item}</option>)}</select></Field>
            <Field label="Industry"><input name="industry" placeholder="e.g. Apparel, consulting" /></Field>
            <Field label="Owner name"><input name="ownerName" required minLength={2} defaultValue={user?.fullName ?? ""} /></Field>
            <Field label="Email"><input name="email" type="email" required defaultValue={user?.primaryEmailAddress?.emailAddress ?? ""} /></Field>
            <Field label="Mobile number"><input name="phone" type="tel" /></Field>
            <Field label="Country"><input name="country" required defaultValue="India" /></Field>
            <Field label="City"><input name="city" /></Field>
            <Field label="Currency"><select name="currency" defaultValue="INR"><option value="INR">INR — Indian Rupee</option><option value="USD">USD — US Dollar</option><option value="EUR">EUR — Euro</option><option value="GBP">GBP — Pound Sterling</option></select></Field>
          </div>
          {error && <InlineError>{error}</InlineError>}
          <button className="button-primary mt-7" disabled={busy}>{busy ? "Creating workspace…" : "Create business workspace"}</button>
        </form>
      </div>
    </main>
  );
}

function DashboardApp({ business }: { business: Business }) {
  const [page, setPage] = useState<Page>("dashboard");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { getToken } = useAuth();
  const { user } = useUser();
  const { organization } = useOrganization();

  const loadWorkspace = async () => {
    const token = await getToken();
    if (!token) { setError("Your session token is unavailable. Please sign in again."); setLoading(false); return; }
    const [dash, customerList, productList, orderList] = await Promise.all([
      request<Dashboard>("/api/dashboard", token),
      request<{ items: Customer[] }>("/api/customers?pageSize=100", token),
      request<{ items: Product[] }>("/api/products?pageSize=100", token),
      request<{ items: Order[] }>("/api/orders?pageSize=100", token),
    ]);
    if (!dash.ok || !customerList.ok || !productList.ok || !orderList.ok) {
      const failed = [dash, customerList, productList, orderList].find((item) => !item.ok);
      setError(failed && !failed.ok ? failed.error : "Could not load workspace data.");
    } else {
      setError("");
      setDashboard(dash.data);
      setCustomers(customerList.data.items);
      setProducts(productList.data.items);
      setOrders(orderList.data.items);
    }
    setLoading(false);
  };
  useEffect(() => { setLoading(true); void loadWorkspace(); }, [getToken, refresh, organization?.id]);

  const createRecord = async (endpoint: string, body: unknown) => {
    const token = await getToken();
    if (!token) return setError("Your session token is unavailable.");
    const result = await request<unknown>(endpoint, token, { method: "POST", body: JSON.stringify(body) });
    if (!result.ok) setError(result.error);
    else {
      setShowForm(false);
      setNotice("Saved successfully.");
      window.setTimeout(() => setNotice(""), 3000);
      setRefresh((value) => value + 1);
    }
  };

  if (loading) return <LoadingScreen label="Loading business data…" />;
  const visibleOrders = page === "dashboard" ? dashboard?.recentOrders ?? [] : orders;
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <aside className="sidebar">
        <div className="flex items-center gap-3 px-5 py-6"><div className="brand-mark">O</div><span className="text-lg font-bold tracking-wide">ORDERO</span></div>
        <div className="mx-3 mb-5 rounded-xl border border-white/10 bg-white/5 px-3 py-3">
          <span className="block truncate text-sm font-semibold text-white">{business.name}</span>
          <span className="mt-1 block text-xs text-indigo-200/60">{business.businessType}</span>
        </div>
        <nav className="space-y-1 px-3" aria-label="Main navigation">
          {([
            ["dashboard", "Overview", "◫"], ["orders", "Orders", "▤"], ["customers", "Customers", "♙"], ["products", "Products & services", "◈"],
          ] as [Page, string, string][]).map(([id, label, icon]) => (
            <button key={id} onClick={() => { setPage(id); setShowForm(false); }} className={`nav-item ${page === id ? "nav-item-active" : ""}`}>
              <span className="w-6 text-center text-base">{icon}</span>{label}
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <UserButton />
              <div className="min-w-0"><span className="block truncate text-xs text-white">{user?.fullName}</span><span className="text-[11px] text-indigo-200/60">Business workspace</span></div>
            </div>
          </div>
          <div className="mt-4"><OrganizationSwitcher hidePersonal afterCreateOrganizationUrl="/" afterSelectOrganizationUrl="/" /></div>
        </div>
      </aside>
      <main className="main-content">
        <header className="flex flex-col justify-between gap-4 border-b border-line bg-white px-5 py-5 sm:flex-row sm:items-center sm:px-8">
          <div><p className="eyebrow">BUSINESS WORKSPACE</p><h1 className="mt-1 text-xl font-bold">{pageTitle(page)}</h1></div>
          {page !== "dashboard" && <button className="button-primary" onClick={() => setShowForm(!showForm)}>{showForm ? "Close form" : addLabel(page)}</button>}
        </header>
        <div className="mx-auto max-w-[1400px] p-5 sm:p-8">
          {error && <InlineError>{error}<button className="ml-3 font-semibold underline" onClick={() => setRefresh((value) => value + 1)}>Retry</button></InlineError>}
          {notice && <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
          {showForm && page !== "dashboard" && <RecordForm page={page} customers={customers} products={products} onSubmit={createRecord} onCancel={() => setShowForm(false)} />}
          {page === "dashboard" && dashboard && (
            <DashboardOverview business={business} dashboard={dashboard} orders={visibleOrders} onRefresh={() => setRefresh((value) => value + 1)} />
          )}
          {page === "orders" && <OrdersView orders={orders} canRecordPayment={["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"].includes(business.role)} onRefresh={() => setRefresh((value) => value + 1)} />}
          {page === "customers" && <CustomersView customers={customers} />}
          {page === "products" && <ProductsView products={products} business={business} />}
        </div>
      </main>
    </div>
  );
}

function DashboardOverview({ business, dashboard, orders, onRefresh }: { business: Business; dashboard: Dashboard; orders: Order[]; onRefresh: () => void }) {
  const money = (value: string | number) => new Intl.NumberFormat(undefined, { style: "currency", currency: business.currency, maximumFractionDigits: 2 }).format(Number(value));
  const statuses = dashboard.ordersByStatus;
  const tiles = [
    { label: "Sales this period", value: money(dashboard.periodSales), hint: `${dashboard.periodOrderCount} orders in selected period`, color: "bg-indigo-50 text-indigo-700" },
    { label: "Outstanding", value: money(dashboard.outstanding), hint: "Unpaid order balance", color: "bg-amber-50 text-amber-700" },
    { label: "Open orders", value: Object.entries(statuses).filter(([status]) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(status)).reduce((sum, [, count]) => sum + count, 0), hint: "Across active statuses", color: "bg-sky-50 text-sky-700" },
    { label: "Completed orders", value: statuses.COMPLETED ?? 0, hint: "Orders marked complete", color: "bg-emerald-50 text-emerald-700" },
  ];
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">LIVE BUSINESS DATA</p><h2 className="mt-1 text-2xl font-bold">Good day</h2><p className="mt-1 text-sm text-muted">Here is your business at a glance.</p></div>
        <button className="button-secondary" onClick={onRefresh}>Refresh data</button>
      </div>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Business metrics">
        {tiles.map((tile) => <div key={tile.label} className="panel p-5"><div className="flex items-center justify-between"><span className="text-sm font-medium text-muted">{tile.label}</span><span className={`grid h-9 w-9 place-items-center rounded-xl text-sm font-bold ${tile.color}`}>↗</span></div><p className="mt-4 text-2xl font-bold tracking-tight">{tile.value}</p><p className="mt-1 text-xs text-muted">{tile.hint}</p></div>)}
      </section>
      <section className="panel mt-7 overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6"><div><h3 className="font-semibold">Recent orders</h3><p className="mt-1 text-xs text-muted">Latest activity across this organization</p></div><span className="rounded-full bg-canvas px-3 py-1 text-xs font-medium text-muted">{orders.length} shown</span></div>
        <OrderTable orders={orders} currency={business.currency} />
      </section>
    </>
  );
}

function OrdersView({ orders, canRecordPayment, onRefresh }: { orders: Order[]; canRecordPayment: boolean; onRefresh: () => void }) {
  const { getToken } = useAuth();
  const [error, setError] = useState("");
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const updateStatus = async (order: Order, status: string) => {
    const token = await getToken();
    if (!token) return setError("Your session token is unavailable.");
    const result = await request<Order>(`/api/orders/${order.id}/status`, token, { method: "PATCH", body: JSON.stringify({ status }) });
    if (!result.ok) setError(result.error);
    else { setError(""); onRefresh(); }
  };
  const recordPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!paymentOrder) return;
    setPaymentBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const token = await getToken();
    if (!token) { setError("Your session token is unavailable."); setPaymentBusy(false); return; }
    const result = await request<unknown>(`/api/orders/${paymentOrder.id}/payments`, token, {
      method: "POST",
      body: JSON.stringify({ amount: form.get("amount"), method: form.get("method"), reference: form.get("reference") || undefined }),
    });
    if (!result.ok) setError(result.error);
    else { setPaymentOrder(null); setError(""); onRefresh(); }
    setPaymentBusy(false);
  };
  return (
    <>
      <section className="panel overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold">All orders</h2><p className="mt-1 text-xs text-muted">{orders.length} records loaded</p></div>
        {error && <InlineError>{error}</InlineError>}
        <OrderTable
          orders={orders}
          currency={orders[0]?.currency ?? "INR"}
          onAdvance={(order) => void updateStatus(order, "SUBMITTED")}
          onPay={canRecordPayment ? (order) => { setError(""); setPaymentOrder(order); } : undefined}
        />
      </section>
      {paymentOrder && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentOrder(null); }}>
          <form className="panel w-full max-w-md p-6" role="dialog" aria-modal="true" aria-labelledby="payment-title" onSubmit={(event) => void recordPayment(event)}>
            <div className="flex items-start justify-between"><div><p className="eyebrow">PAYMENT ENTRY</p><h2 id="payment-title" className="mt-1 text-lg font-bold">Record payment</h2><p className="mt-1 text-sm text-muted">{paymentOrder.orderNumber}</p></div><button type="button" className="button-secondary !px-3 !py-2" onClick={() => setPaymentOrder(null)} aria-label="Close payment form">Close</button></div>
            <div className="mt-5 space-y-4">
              <Field label={`Amount (${paymentOrder.currency})`}><input name="amount" required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
              <Field label="Payment method"><select name="method" defaultValue="BANK_TRANSFER"><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="CHEQUE">Cheque</option><option value="ONLINE">Online (recorded manually)</option><option value="CREDIT">Credit</option></select></Field>
              <Field label="Reference"><input name="reference" maxLength={160} /></Field>
            </div>
            {error && <InlineError>{error}</InlineError>}
            <button className="button-primary mt-6 w-full" disabled={paymentBusy}>{paymentBusy ? "Recording…" : "Record payment"}</button>
          </form>
        </div>
      )}
    </>
  );
}

function OrderTable({ orders, currency, onAdvance, onPay }: { orders: Order[]; currency: string; onAdvance?: (order: Order) => void; onPay?: (order: Order) => void }) {
  const money = (value: string) => new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value));
  if (!orders.length) return <EmptyState title="No orders yet" detail="Orders you create will appear here." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-left text-sm">
        <thead><tr className="table-head"><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th className="text-right">Total</th>{(onAdvance || onPay) && <th className="text-right">Action</th>}</tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id} className="table-row">
          <td className="font-semibold text-ink">{order.orderNumber}</td><td>{order.customer?.name ?? "Walk-in"}</td><td>{new Date(order.createdAt).toLocaleDateString()}</td>
          <td><span className={`status-pill status-${order.status.toLowerCase()}`}>{labelStatus(order.status)}</span></td><td className="text-right font-semibold">{money(order.total)}</td>
          {(onAdvance || onPay) && <td className="space-x-3 text-right">
            {onAdvance && order.status === "PENDING" && <button className="text-xs font-semibold text-brand hover:underline" onClick={() => onAdvance(order)}>Submit</button>}
            {onPay && hasOutstanding(order) && !["CANCELLED", "REJECTED", "RETURNED"].includes(order.status) && <button className="text-xs font-semibold text-brand hover:underline" onClick={() => onPay(order)}>Payment</button>}
          </td>}
        </tr>)}</tbody>
      </table>
    </div>
  );
}

function CustomersView({ customers }: { customers: Customer[] }) {
  if (!customers.length) return <EmptyState title="No customers added" detail="Add your first customer to create orders." />;
  return <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{customers.map((customer) => <div key={customer.id} className="panel p-5"><div className="flex items-start gap-3"><div className="avatar">{customer.name.slice(0, 1).toUpperCase()}</div><div className="min-w-0"><h3 className="truncate font-semibold">{customer.name}</h3>{customer.company && <p className="truncate text-sm text-muted">{customer.company}</p>}</div></div><div className="mt-5 space-y-2 border-t border-line pt-4 text-sm text-muted">{customer.email && <p className="truncate">{customer.email}</p>}{customer.phone && <p>{customer.phone}</p>}</div></div>)}</section>;
}

function ProductsView({ products, business }: { products: Product[]; business: Business }) {
  const money = (value: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: business.currency, maximumFractionDigits: 2 }).format(Number(value));
  if (!products.length) return <EmptyState title="No products or services yet" detail="Create a product or service to use it on an order." />;
  return <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{products.map((product) => <div key={product.id} className="panel p-5"><div className="flex items-center justify-between"><span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{product.kind === "SERVICE" ? "Service" : "Product"}</span><span className="text-xs text-muted">{product.sku || "No SKU"}</span></div><h3 className="mt-4 font-semibold">{product.name}</h3><p className="mt-3 text-xl font-bold">{money(product.sellingPrice)}</p></div>)}</section>;
}

function RecordForm({ page, customers, products, onSubmit, onCancel }: { page: Exclude<Page, "dashboard">; customers: Customer[]; products: Product[]; onSubmit: (endpoint: string, body: unknown) => Promise<void>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    let endpoint = "";
    let body: Record<string, unknown> = {};
    if (page === "customers") {
      endpoint = "/api/customers";
      body = { name: form.get("name"), company: form.get("company") || undefined, email: form.get("email") || undefined, phone: form.get("phone") || undefined, taxId: form.get("taxId") || undefined };
    } else if (page === "products") {
      endpoint = "/api/products";
      body = { name: form.get("name"), kind: form.get("kind"), sku: form.get("sku") || undefined, sellingPrice: form.get("sellingPrice"), taxPercent: form.get("taxPercent") || "0", unit: form.get("unit") || "unit", trackInventory: false };
    } else {
      endpoint = "/api/orders";
      const productId = String(form.get("productId") || "");
      const selected = products.find((product) => product.id === productId);
      body = {
        customerId: form.get("customerId") || null,
        items: [{
          productId: selected?.id ?? null,
          description: selected?.name ?? form.get("description"),
          unit: "unit", quantity: form.get("quantity") || "1",
          ...(selected ? {} : { unitPrice: form.get("unitPrice") }),
          discountPercent: form.get("discountPercent") || "0",
        }],
      };
    }
    await onSubmit(endpoint, body);
    setBusy(false);
  };
  return (
    <form className="panel mb-6 max-w-3xl p-5 sm:p-7" onSubmit={(event) => void submit(event)}>
      <div className="mb-5 flex items-center justify-between"><div><p className="eyebrow">NEW RECORD</p><h2 className="mt-1 text-lg font-bold">Add {page === "orders" ? "order" : page === "customers" ? "customer" : "product or service"}</h2></div><button type="button" className="button-secondary !px-3 !py-2" onClick={onCancel}>Cancel</button></div>
      <div className="grid gap-4 sm:grid-cols-2">
        {page === "customers" && <>
          <Field label="Customer name"><input name="name" required /></Field><Field label="Company"><input name="company" /></Field>
          <Field label="Email"><input name="email" type="email" /></Field><Field label="Phone"><input name="phone" type="tel" /></Field>
          <Field label="Tax ID"><input name="taxId" /></Field>
        </>}
        {page === "products" && <>
          <Field label="Name"><input name="name" required /></Field><Field label="Type"><select name="kind"><option value="PRODUCT">Product</option><option value="SERVICE">Service</option></select></Field>
          <Field label="SKU"><input name="sku" /></Field><Field label="Unit"><input name="unit" defaultValue="unit" required /></Field>
          <Field label="Selling price"><input name="sellingPrice" required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
          <Field label="Tax rate (%)"><input name="taxPercent" defaultValue="0" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
        </>}
        {page === "orders" && <>
          <Field label="Customer"><select name="customerId" defaultValue=""><option value="">Walk-in customer</option>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select></Field>
          <Field label="Product / service"><select name="productId" defaultValue=""><option value="">Custom line</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name} — {product.sellingPrice}</option>)}</select></Field>
          <Field label="Custom item description"><input name="description" placeholder="Required for custom line" /></Field>
          <Field label="Quantity"><input name="quantity" required defaultValue="1" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
          <Field label="Custom unit price"><input name="unitPrice" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
          <Field label="Discount (%)"><input name="discountPercent" defaultValue="0" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,4})?" /></Field>
        </>}
      </div>
      {error && <InlineError>{error}</InlineError>}
      <button className="button-primary mt-6" disabled={busy}>{busy ? "Saving…" : "Save record"}</button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium text-ink">{label}<span className="mt-1.5 block">{children}</span></label>;
}
function InlineError({ children }: { children: ReactNode }) { return <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{children}</div>; }
function BrandHeader() { return <div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="brand-mark">O</div><span className="font-bold tracking-wide text-ink">ORDERO</span></div><UserButton /></div>; }
function LoadingScreen({ label }: { label: string }) { return <main className="grid min-h-screen place-items-center bg-canvas"><div className="text-center"><div className="loading-mark mx-auto">O</div><p className="mt-4 text-sm font-medium text-muted">{label}</p></div></main>; }
function MessageScreen({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) { return <main className="grid min-h-screen place-items-center bg-canvas p-5"><div className="panel max-w-lg p-8"><p className="eyebrow">WORKSPACE ERROR</p><h1 className="mt-2 text-xl font-bold">{title}</h1><p className="mt-3 text-sm leading-6 text-muted">{message}</p><button className="button-primary mt-5" onClick={onRetry}>Try again</button></div></main>; }
function EmptyState({ title, detail }: { title: string; detail: string }) { return <div className="grid min-h-56 place-items-center p-8 text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-lg text-brand">◇</div><h3 className="mt-4 font-semibold">{title}</h3><p className="mt-1 text-sm text-muted">{detail}</p></div></div>; }

function pageTitle(page: Page) { return ({ dashboard: "Overview", orders: "Orders", customers: "Customers", products: "Products & services" })[page]; }
function addLabel(page: Page) { return page === "orders" ? "+ New order" : page === "customers" ? "+ Add customer" : "+ Add product"; }
function labelStatus(status: string) { return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function hasOutstanding(order: Order) {
  const scaled = (value: string) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0").slice(0, 4));
  };
  return scaled(order.total) > scaled(order.amountPaid ?? "0");
}
