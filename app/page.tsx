import { getSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

type Message = { id: string; from_name: string | null; from_email: string | null; subject: string | null; body: string | null; received_at: string | null; status: string | null; assigned_to: string | null };
type Approval = { id: string; message_id: string; status: string | null; draft_reply: string | null; internal_summary: string | null; proposed_items: unknown; total_amount: number | string | null; created_at: string | null; reviewer: string | null };
type Order = { id: string; company_id: string; po_number: string | null; order_date: string | null; status: string | null; carrier: string | null; tracking_number: string | null; eta: string | null; total_amount: number | string | null };
type Product = { sku: string; name: string; category: string | null; stock_qty: number | null; moq: number | null; unit: string | null; active: boolean | null };
type Company = { id: string; name: string; industry: string | null; price_tier: string | null; account_status: string | null };

function dateLabel(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}
function money(value: number | string | null) {
  if (value === null || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(amount);
}
function Status({ value }: { value: string | null }) {
  const status = (value || "unknown").replaceAll("_", " ");
  const normalized = (value || "").toLowerCase();
  const tone = normalized === "pending" || normalized === "needs_review"
    ? "border-amber-200 bg-amber-50 text-amber-800"
    : normalized === "approved" || normalized === "active" || normalized === "delivered"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : normalized === "rejected" || normalized === "cancelled" || normalized === "on_hold"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-slate-200 bg-slate-50 text-slate-600";
  return <span className={"inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize " + tone}>{status}</span>;
}
function SectionTitle({ label, title, detail }: { label: string; title: string; detail: string }) {
  return <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[0.17em] text-slate-400">{label}</p><h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">{title}</h2><p className="mt-1 text-xs text-slate-500">{detail}</p></div>;
}
function Empty({ children }: { children: string }) {
  return <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">{children}</div>;
}
function DataError({ title, message }: { title: string; message: string }) {
  return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3"><p className="text-xs font-semibold text-rose-800">{title}</p><p className="mt-1 break-words text-xs leading-5 text-rose-700">{message}</p></div>;
}

export default async function Home() {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return <main className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-5"><section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#123b35] text-lg font-bold text-white">N</div><p className="mt-6 text-xs font-bold uppercase tracking-[0.16em] text-[#24745e]">Northwind setup</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Connect your Supabase project</h1><p className="mt-2 text-sm leading-6 text-slate-600">Add your Supabase project URL and anon key to the local environment to load operational records.</p><pre className="mt-5 overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-100">{"SUPABASE_URL=https://your-project.supabase.co\nSUPABASE_ANON_KEY=your-anon-key"}</pre><p className="mt-4 text-xs leading-5 text-slate-500">Use the anon/public key here. Never put the service-role key in this application.</p></section></main>;
  }

  const [messagesResult, approvalsResult, ordersResult, productsResult, companiesResult, messageCountResult, pendingCountResult, orderCountResult, companyCountResult] = await Promise.all([
    supabase.from("inbound_messages").select("id,from_name,from_email,subject,body,received_at,status,assigned_to").order("received_at", { ascending: false }).limit(6),
    supabase.from("approvals").select("id,message_id,status,draft_reply,internal_summary,proposed_items,total_amount,created_at,reviewer").eq("status", "pending").order("created_at", { ascending: false }).limit(6),
    supabase.from("orders").select("id,company_id,po_number,order_date,status,carrier,tracking_number,eta,total_amount").order("order_date", { ascending: false }).limit(6),
    supabase.from("products").select("sku,name,category,stock_qty,moq,unit,active").eq("active", true).order("stock_qty", { ascending: true }).limit(8),
    supabase.from("companies").select("id,name,industry,price_tier,account_status").order("name", { ascending: true }).limit(6),
    supabase.from("inbound_messages").select("id", { count: "exact", head: true }),
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("orders").select("id", { count: "exact", head: true }),
    supabase.from("companies").select("id", { count: "exact", head: true }).eq("account_status", "active"),
  ]);

  const errors = [
    messagesResult.error && { title: "Messages", message: messagesResult.error.message },
    approvalsResult.error && { title: "Approvals", message: approvalsResult.error.message },
    ordersResult.error && { title: "Orders", message: ordersResult.error.message },
    productsResult.error && { title: "Inventory", message: productsResult.error.message },
    companiesResult.error && { title: "Customers", message: companiesResult.error.message },
    messageCountResult.error && { title: "Message count", message: messageCountResult.error.message },
    pendingCountResult.error && { title: "Approval count", message: pendingCountResult.error.message },
    orderCountResult.error && { title: "Order count", message: orderCountResult.error.message },
    companyCountResult.error && { title: "Customer count", message: companyCountResult.error.message },
  ].filter((item): item is { title: string; message: string } => Boolean(item));

  const messages = (messagesResult.data || []) as Message[];
  const approvals = (approvalsResult.data || []) as Approval[];
  const orders = (ordersResult.data || []) as Order[];
  const products = (productsResult.data || []) as Product[];
  const companies = (companiesResult.data || []) as Company[];
  const lowStock = products.filter((product) => product.stock_qty !== null && product.moq !== null && product.stock_qty <= product.moq);
  const metrics = [
    { label: "Inbound messages", value: messageCountResult.count ?? "—", detail: "All recorded customer messages" },
    { label: "Pending approvals", value: pendingCountResult.count ?? "—", detail: "Awaiting staff review" },
    { label: "Orders tracked", value: orderCountResult.count ?? "—", detail: "Orders in the operations database" },
    { label: "Active accounts", value: companyCountResult.count ?? "—", detail: "Customer accounts marked active" },
  ];

  return (
    <div className="min-h-screen bg-[#f6f8fb] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-[76px] items-center gap-3 border-b border-slate-100 px-6"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#123b35] text-sm font-bold text-white">N</div><div><p className="text-sm font-bold tracking-tight text-slate-950">Northwind</p><p className="text-[11px] font-medium tracking-wide text-slate-500">OPERATIONS</p></div></div>
        <div className="px-4 pt-7"><p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspace</p><nav className="mt-3 space-y-1" aria-label="Main navigation">{[["Overview", "#overview"], ["Messages", "#messages"], ["Approvals", "#approvals"], ["Orders", "#orders"], ["Inventory", "#inventory"], ["Customers", "#customers"]].map(([label, href], index) => <a key={label} href={href} className={"flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition " + (index === 0 ? "bg-[#eaf2ef] text-[#174b40]" : "text-slate-600 hover:bg-slate-50 hover:text-slate-950")}><span className={"h-1.5 w-1.5 rounded-full " + (index === 0 ? "bg-[#24745e]" : "bg-slate-300")} />{label}</a>)}</nav></div>
        <div className="mt-auto p-4"><div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/80"><p className="text-xs font-semibold text-slate-800">AI operations layer</p><p className="mt-1 text-xs leading-5 text-slate-500">AI assists with decisions. Business rules and approval controls remain authoritative.</p></div><div className="mt-4 flex items-center gap-3 border-t border-slate-100 px-2 pt-4"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">NW</div><div><p className="text-xs font-semibold text-slate-800">Northwind team</p><p className="text-[11px] text-slate-500">Demo workspace</p></div></div></div>
      </aside>

      <main id="overview" className="lg:pl-64">
        <header className="sticky top-0 z-10 flex h-[76px] items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur sm:px-8"><div><p className="text-xs font-medium text-slate-500">Northwind Supply Co. / Workspace</p><h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-950">Operations overview</h1></div><span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Connected to Supabase</span></header>
        <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8">
          <section className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-[#24745e]">LIVE OPERATIONS DATA</p><h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-[28px]">Business overview</h2><p className="mt-1 text-sm text-slate-500">Customer activity, approvals and fulfilment in one workspace.</p></div><p className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">Data is read from your Supabase database on the server.</p></section>
          {errors.length > 0 ? <section className="mb-6 space-y-2" aria-label="Database warnings">{errors.map((error) => <DataError key={error.title} title={error.title + " query failed"} message={error.message} />)}</section> : null}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Business metrics">{metrics.map((metric) => <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"><p className="text-sm font-medium text-slate-500">{metric.label}</p><p className="mt-4 text-3xl font-semibold tracking-tight text-slate-900">{metric.value}</p><p className="mt-2 text-xs text-slate-400">{metric.detail}</p></article>)}</section>

          <section className="mt-8 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
            <article id="messages" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"><SectionTitle label="Customer operations" title="Recent messages" detail="Incoming requests from customer accounts." />{messages.length ? <div className="divide-y divide-slate-100">{messages.map((message) => <div key={message.id} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-900">{message.from_name || message.from_email || "Unknown sender"}</p><Status value={message.status} /></div><p className="mt-1 text-sm font-medium text-slate-700">{message.subject || "No subject"}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{message.body || "No message body"}</p><div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-400"><span>{message.id}</span><span>{dateLabel(message.received_at)}</span></div></div>)}</div> : <Empty>{messagesResult.error ? "Messages could not be loaded. See the database warning above." : "No inbound messages found."}</Empty>}</article>
            <article id="approvals" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"><SectionTitle label="Human in the loop" title="Pending approvals" detail="AI-proposed actions awaiting staff review." />{approvals.length ? <div className="space-y-3">{approvals.map((approval) => <div key={approval.id} className="rounded-xl border border-slate-200 p-4"><div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{approval.id}</p><Status value={approval.status} /></div><p className="mt-2 text-sm font-semibold text-slate-800">Message {approval.message_id}</p><p className="mt-1 line-clamp-3 text-xs leading-5 text-slate-500">{approval.internal_summary || approval.draft_reply || "No summary or draft is available."}</p><div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3"><span className="text-[11px] text-slate-400">{dateLabel(approval.created_at)}</span><div className="text-right"><p className="text-[10px] text-slate-400">Preliminary merchandise subtotal</p><p className="text-sm font-semibold text-slate-900">{money(approval.total_amount)}</p></div></div></div>)}</div> : <Empty>{approvalsResult.error ? "Approvals could not be loaded. See the database warning above." : "No pending approvals."}</Empty>}</article>
          </section>

          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <article id="orders" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"><SectionTitle label="Fulfilment" title="Recent orders" detail="Order status, carrier and delivery estimates." />{orders.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs"><thead><tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400"><th className="pb-3 font-semibold">Order</th><th className="pb-3 font-semibold">Customer</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 text-right font-semibold">Total</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id} className="border-b border-slate-50 last:border-0"><td className="py-3 pr-3"><p className="font-semibold text-slate-800">{order.id}</p><p className="mt-1 text-[10px] text-slate-400">{order.po_number || dateLabel(order.order_date)}</p></td><td className="py-3 pr-3 text-slate-500">{order.company_id}</td><td className="py-3 pr-3"><Status value={order.status} /></td><td className="py-3 text-right font-semibold text-slate-800">{money(order.total_amount)}</td></tr>)}</tbody></table></div> : <Empty>{ordersResult.error ? "Orders could not be loaded. See the database warning above." : "No orders found."}</Empty>}</article>
            <article id="inventory" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"><SectionTitle label="Supply" title="Inventory snapshot" detail="Active products with the lowest recorded stock quantities." />{products.length ? <div className="space-y-3">{products.map((product) => <div key={product.sku} className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 last:border-0 last:pb-0"><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-800">{product.name}</p><p className="mt-1 text-[10px] text-slate-400">{product.sku} · {product.category || "Uncategorized"}</p></div><div className="shrink-0 text-right"><p className="text-sm font-semibold tabular-nums text-slate-900">{product.stock_qty ?? "—"}</p><p className="text-[10px] text-slate-400">MOQ {product.moq ?? "—"} {product.unit || ""}</p></div></div>)}</div> : <Empty>{productsResult.error ? "Inventory could not be loaded. See the database warning above." : "No active products found."}</Empty>}{lowStock.length ? <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{lowStock.length} displayed products have stock at or below their minimum order quantity. This is a review signal, not an automatic reorder rule.</p> : null}</article>
          </section>

          <section id="customers" className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"><SectionTitle label="Customer accounts" title="Accounts" detail="Customer companies and their commercial tiers." />{companies.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{companies.map((company) => <div key={company.id} className="rounded-xl border border-slate-200 p-4"><div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold text-slate-900">{company.name}</p><Status value={company.account_status} /></div><p className="mt-2 text-xs text-slate-500">{company.industry || "Industry not recorded"}</p><div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs"><span className="text-slate-400">{company.id}</span><span className="font-semibold text-slate-700">Tier {company.price_tier || "—"}</span></div></div>)}</div> : <Empty>{companiesResult.error ? "Customer accounts could not be loaded. See the database warning above." : "No customer accounts found."}</Empty>}</section>
          <footer className="py-8 text-center text-xs text-slate-400">Northwind Operations · Supabase-backed workspace</footer>
        </div>
      </main>
    </div>
  );
}
