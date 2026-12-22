-- DEMO ONLY: exposes selected Northwind dashboard fields to unauthenticated visitors.
-- Run this only when every row in these five tables is fictional demo data.
-- Do not use this policy set for a production database containing real customer or staff data.
--
-- RLS restricts access to SELECT only. Column-level grants limit which fields the anon
-- role can read. No INSERT, UPDATE, DELETE, or service-role access is granted here.

grant usage on schema public to anon;

alter table public.inbound_messages enable row level security;
alter table public.approvals enable row level security;
alter table public.orders enable row level security;
alter table public.products enable row level security;
alter table public.companies enable row level security;

drop policy if exists "Northwind demo public read" on public.inbound_messages;
create policy "Northwind demo public read"
  on public.inbound_messages for select to anon
  using (true);

drop policy if exists "Northwind demo public read" on public.approvals;
create policy "Northwind demo public read"
  on public.approvals for select to anon
  using (true);

drop policy if exists "Northwind demo public read" on public.orders;
create policy "Northwind demo public read"
  on public.orders for select to anon
  using (true);

drop policy if exists "Northwind demo public read" on public.products;
create policy "Northwind demo public read"
  on public.products for select to anon
  using (true);

drop policy if exists "Northwind demo public read" on public.companies;
create policy "Northwind demo public read"
  on public.companies for select to anon
  using (true);

grant select (id, from_name, from_email, subject, body, received_at, status, assigned_to)
  on public.inbound_messages to anon;

grant select (id, message_id, status, draft_reply, internal_summary, proposed_items, total_amount, created_at, reviewer)
  on public.approvals to anon;

grant select (id, company_id, po_number, order_date, status, carrier, tracking_number, eta, total_amount)
  on public.orders to anon;

grant select (sku, name, category, stock_qty, moq, unit, active)
  on public.products to anon;

grant select (id, name, industry, price_tier, account_status)
  on public.companies to anon;
