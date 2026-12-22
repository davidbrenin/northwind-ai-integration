const navigation = [
  { label: "Overview", href: "#overview", active: true },
  { label: "Messages", href: "#messages" },
  { label: "Approvals", href: "#approvals" },
  { label: "Quotes", href: "#quotes" },
  { label: "Orders", href: "#orders" },
  { label: "Inventory", href: "#inventory" },
  { label: "Customers", href: "#customers" },
];

const metrics = [
  { label: "Open messages", value: "—", note: "Live data not connected" },
  { label: "Pending approvals", value: "—", note: "Live data not connected" },
  { label: "Active orders", value: "—", note: "Live data not connected" },
  { label: "Inventory alerts", value: "—", note: "Live data not connected" },
];

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950">{title}</h2>
      {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-8 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-500 shadow-sm ring-1 ring-slate-200">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
          <path d="M14 3.75v4h4M9 12h6M9 15.5h6" />
        </svg>
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{description}</p>
    </div>
  );
}

export default function Home() {
  return (
    <div id="overview" className="min-h-screen bg-[#f6f8fb] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-[76px] items-center gap-3 border-b border-slate-100 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#123b35] text-sm font-bold text-white">N</div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-950">Northwind</p>
            <p className="text-[11px] font-medium tracking-wide text-slate-500">OPERATIONS</p>
          </div>
        </div>

        <div className="px-4 pt-7">
          <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspace</p>
          <nav className="mt-3 space-y-1" aria-label="Main navigation">
            {navigation.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${item.active ? "bg-[#eaf2ef] text-[#174b40]" : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${item.active ? "bg-[#24745e]" : "bg-slate-300"}`} />
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="mt-auto p-4">
          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/80">
            <p className="text-xs font-semibold text-slate-800">AI operations layer</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">AI assists with decisions. Your business rules and approval controls remain authoritative.</p>
          </div>
          <div className="mt-4 flex items-center gap-3 border-t border-slate-100 px-2 pt-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">NW</div>
            <div>
              <p className="text-xs font-semibold text-slate-800">Northwind team</p>
              <p className="text-[11px] text-slate-500">Workspace preview</p>
            </div>
          </div>
        </div>
      </aside>

      <main className="lg:pl-64">
        <header className="sticky top-0 z-10 flex h-[76px] items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur sm:px-8">
          <div>
            <p className="text-xs font-medium text-slate-500">Northwind Supply Co. / Workspace</p>
            <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-950">Operations overview</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Preview mode
            </span>
            <div className="hidden h-9 w-9 items-center justify-center rounded-full bg-[#eaf2ef] text-xs font-bold text-[#174b40] sm:flex">NW</div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8">
          <section className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-[#24745e]">MONDAY, WORKSPACE PREVIEW</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-[28px]">Good morning</h2>
              <p className="mt-1 text-sm text-slate-500">A unified view of customer activity, approvals and fulfilment.</p>
            </div>
            <p className="max-w-md rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-5 text-slate-500">
              Dashboard layout is ready. Connect the Supabase data layer to replace these placeholders with live business records.
            </p>
          </section>

          <section aria-label="Business metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric) => (
              <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <p className="text-sm font-medium text-slate-500">{metric.label}</p>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-900">{metric.value}</p>
                <p className="mt-2 text-xs text-slate-400">{metric.note}</p>
              </article>
            ))}
          </section>

          <section className="mt-8 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
            <article id="messages" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
              <SectionHeading eyebrow="Customer operations" title="Recent messages" description="Incoming requests awaiting classification and action." />
              <EmptyState title="No live messages loaded" description="Customer messages will appear here when the application is connected to the inbound_messages table." />
            </article>

            <article id="approvals" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
              <SectionHeading eyebrow="Human in the loop" title="Approval queue" description="Review AI-proposed actions before they affect customers." />
              <EmptyState title="Approval queue is not connected" description="Pending approvals will appear here with the proposed response, supporting context and review controls." />
            </article>
          </section>

          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            <article id="orders" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
              <SectionHeading eyebrow="Fulfilment" title="Order activity" description="Track order progress, delivery exceptions and fulfilment status." />
              <EmptyState title="No order activity loaded" description="Orders and delivery exceptions will be shown here once live records are connected." />
            </article>

            <article id="inventory" className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
              <SectionHeading eyebrow="Supply" title="Inventory watch" description="Surface low-stock items and products requiring attention." />
              <EmptyState title="Inventory data is not connected" description="Stock levels, minimum order quantities and replenishment warnings will appear here." />
            </article>
          </section>

          <section id="quotes" className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
            <SectionHeading eyebrow="Sales pipeline" title="Quotes and customer accounts" description="A consolidated view of commercial activity across customer accounts." />
            <EmptyState title="Sales workspace is ready for data" description="Quotes, quote line items and customer account context will be surfaced here after the data layer is connected." />
          </section>

          <section id="customers" className="mt-6 rounded-xl border border-slate-200 bg-[#123b35] p-6 text-white sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">Built for controlled automation</p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight">AI handles the busywork. Your team stays in control.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">Northwind brings customer communication, product knowledge and operational workflows into one workspace, with explicit human approval for consequential business actions.</p>
          </section>

          <footer className="py-8 text-center text-xs text-slate-400">Northwind Operations · Application preview</footer>
        </div>
      </main>
    </div>
  );
}
