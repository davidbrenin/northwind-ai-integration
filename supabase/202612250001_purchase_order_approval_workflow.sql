-- Customer email and RFQ order fulfillment. Apply after the base schema and
-- staff_auth_and_approval_review.sql. AI message finalization is replaced below
-- so new approvals retain their classified intent.

-- Remove direct Data API updates, including previously granted column privileges.
revoke all on public.approvals, public.inbound_messages from authenticated;
grant select on public.approvals, public.inbound_messages to authenticated;
do $$
declare
  current_table text;
  column_names text;
begin
  foreach current_table in array array['approvals', 'inbound_messages'] loop
    select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position)
      into column_names
      from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = current_table;
    if column_names is not null then
      execute format('revoke update (%s) on table public.%I from authenticated', column_names, current_table);
    end if;
  end loop;
end;
$$;
drop policy if exists "reviewers can update pending approvals" on public.approvals;
drop policy if exists "reviewers can update inbound messages" on public.inbound_messages;

alter table public.approvals
  add column if not exists intent text not null default 'other',
  add column if not exists purchase_order_number text;

do $$
begin
  alter table public.approvals drop constraint if exists approvals_intent_check;
  alter table public.approvals add constraint approvals_intent_check
    check (intent in ('rfq', 'purchase_order', 'order_status', 'returns', 'policy_question', 'complaint', 'spam', 'other'));
end;
$$;

-- Recover intent from existing agent-run output where available.
update public.approvals a
set intent = r.output #>> '{analysis,intent}'
from public.agent_runs r
where r.output->>'approval_id' = a.id
  and r.output #>> '{analysis,intent}' in ('rfq', 'purchase_order', 'order_status', 'returns', 'policy_question', 'complaint', 'spam', 'other');

-- Seed/demo RFQs predate agent-run output and can be recognized by their subject.
update public.approvals a
set intent = 'rfq'
from public.inbound_messages m
where m.id = a.message_id
  and a.intent = 'other'
  and coalesce(m.subject, '') ilike '%rfq%'
  and jsonb_typeof(a.proposed_items) = 'array'
  and jsonb_array_length(a.proposed_items) > 0;

create table if not exists public.customer_email_outbox (
  id bigserial primary key,
  approval_id text not null unique references public.approvals(id),
  recipient text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'unknown')),
  attempts integer not null default 0,
  gmail_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.customer_email_outbox enable row level security;
revoke all on public.customer_email_outbox from anon, authenticated;
grant select on public.customer_email_outbox to authenticated;
drop policy if exists "staff can read customer email outbox" on public.customer_email_outbox;
create policy "staff can read customer email outbox"
  on public.customer_email_outbox for select to authenticated
  using (exists (
    select 1 from public.staff_users s
    where s.auth_user_id = (select auth.uid())
  ));

drop function if exists public.review_approval(text, text, text, text);
drop function if exists public.review_approval(text, text, text, text, jsonb);
drop function if exists public.review_approval(text, text, text, text, jsonb, text);
create function public.review_approval(
  p_approval_id text,
  p_decision text,
  p_draft_reply text,
  p_review_notes text,
  p_proposed_items jsonb,
  p_purchase_order_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_staff public.staff_users%rowtype;
  v_approval public.approvals%rowtype;
  v_message public.inbound_messages%rowtype;
  v_company public.companies%rowtype;
  v_contact_count integer;
  v_order_id text;
  v_outbox_id bigint;
  v_item jsonb;
  v_proposed_items jsonb;
  v_product record;
  v_sku text;
  v_qty integer;
  v_submitted_price numeric;
  v_current_price numeric;
  v_line_total numeric;
  v_order_total numeric := 0;
  v_items_count integer := 0;
  v_seen_skus text[] := array[]::text[];
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then raise exception 'invalid decision'; end if;
  if length(trim(coalesce(p_draft_reply, ''))) = 0 then raise exception 'draft reply is required'; end if;

  select * into v_staff
  from public.staff_users
  where auth_user_id = auth.uid();
  if not found or v_staff.role not in ('owner', 'sales_manager') then
    raise exception 'staff reviewer role required';
  end if;

  select * into v_approval
  from public.approvals
  where id = p_approval_id
  for update;
  if not found then raise exception 'approval not found'; end if;
  if v_approval.status <> 'pending' then raise exception 'approval already reviewed'; end if;
  v_proposed_items := coalesce(p_proposed_items, v_approval.proposed_items);

  if p_decision = 'approved' then
    select * into v_message
    from public.inbound_messages
    where id = v_approval.message_id;
    if not found or coalesce(trim(v_message.from_email), '') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'manual review required: customer email address is missing or invalid';
    end if;

    if v_approval.intent in ('rfq', 'purchase_order') then
      select count(distinct c.company_id)::integer, min(c.company_id)
      into v_contact_count, v_company.id
      from public.contacts c
      where lower(trim(c.email)) = lower(trim(v_message.from_email));
      if v_contact_count <> 1 or v_company.id is null then
        raise exception 'manual review required: sender must match exactly one customer account';
      end if;

      select * into v_company from public.companies where id = v_company.id for update;
      if not found or v_company.account_status <> 'active' then
        raise exception 'manual review required: customer account is missing or inactive';
      end if;
      if jsonb_typeof(v_proposed_items) is distinct from 'array' then
        raise exception 'manual review required: quote or order line items are malformed';
      end if;
      if jsonb_array_length(v_proposed_items) = 0 or jsonb_array_length(v_proposed_items) > 50 then
        raise exception 'manual review required: quote or order has no complete priced line items';
      end if;

      -- Lock products in stable order to avoid deadlocks when orders overlap.
      perform p.sku
      from public.products p
      join (
        select distinct coalesce(x.value->>'sku', '') as sku
        from jsonb_array_elements(v_proposed_items) as x(value)
      ) requested on requested.sku = p.sku
      order by p.sku
      for update of p;

      for v_item in select value from jsonb_array_elements(v_proposed_items) loop
        v_sku := upper(trim(coalesce(v_item->>'sku', '')));
        begin
          v_qty := coalesce(v_item->>'quantity', v_item->>'qty')::integer;
          v_submitted_price := (v_item->>'unit_price')::numeric;
        exception when others then
          raise exception 'manual review required: invalid quantity or price for SKU %', v_sku;
        end;
        if v_sku = '' or v_qty is null or v_qty <= 0 or v_submitted_price is null then
          raise exception 'manual review required: invalid line item for SKU %', v_sku;
        end if;
        if v_sku = any(v_seen_skus) then
          raise exception 'manual review required: duplicate SKU % must be consolidated', v_sku;
        end if;
        v_seen_skus := array_append(v_seen_skus, v_sku);

        begin
          select p.active, p.stock_qty, p.moq, p.hazmat,
            case v_company.price_tier
              when 'A' then p.tier_a_price
              when 'B' then p.tier_b_price
              when 'C' then p.tier_c_price
              else null
            end as account_unit_price
          into strict v_product
          from public.products p
          where p.sku = v_sku;
        exception when no_data_found then
          raise exception 'manual review required: SKU % is not in the product catalog', v_sku;
        end;

        if v_product.active is distinct from true then
          raise exception 'manual review required: SKU % is inactive', v_sku;
        end if;
        if v_approval.intent = 'purchase_order' and coalesce(v_product.hazmat, false) then
          raise exception 'manual review required: SKU % requires hazardous-goods review', v_sku;
        end if;
        if v_approval.intent = 'purchase_order' and (v_product.moq is null or v_qty < v_product.moq) then
          raise exception 'manual review required: SKU % is below its minimum order quantity', v_sku;
        end if;
        if v_approval.intent = 'purchase_order' and (v_product.stock_qty is null or v_qty > v_product.stock_qty) then
          raise exception 'manual review required: SKU % exceeds current inventory', v_sku;
        end if;
        v_current_price := v_product.account_unit_price;
        if v_current_price is null or v_submitted_price <> v_current_price then
          raise exception 'manual review required: current account pricing changed for SKU %', v_sku;
        end if;
        v_line_total := round(v_qty * v_submitted_price, 2);
        v_order_total := v_order_total + v_line_total;
        v_items_count := v_items_count + 1;
      end loop;

      if v_items_count = 0 then
        raise exception 'manual review required: quote or order has no priced line items';
      end if;

      if v_approval.intent = 'purchase_order' then
        if coalesce(trim(p_purchase_order_number), trim(v_approval.purchase_order_number), '') = '' then
          raise exception 'manual review required: confirmed customer purchase order number is required';
        end if;
        v_order_id := 'ORD-AI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
        insert into public.orders (id, company_id, po_number, order_date, status, total_amount, notes)
        values (v_order_id, v_company.id, coalesce(nullif(trim(p_purchase_order_number), ''), trim(v_approval.purchase_order_number)), current_date, 'processing', v_order_total,
          'Created from approved customer purchase order, approval ' || v_approval.id || ' for message ' || v_approval.message_id);

        for v_item in select value from jsonb_array_elements(v_proposed_items) loop
          v_sku := upper(trim(v_item->>'sku'));
          v_qty := coalesce(v_item->>'quantity', v_item->>'qty')::integer;
          v_submitted_price := (v_item->>'unit_price')::numeric;
          v_line_total := round(v_qty * v_submitted_price, 2);
          insert into public.order_items (order_id, sku, quantity, unit_price, line_total)
          values (v_order_id, v_sku, v_qty, v_submitted_price, v_line_total);
          update public.products set stock_qty = stock_qty - v_qty where sku = v_sku;
        end loop;
      end if;
    end if;

    insert into public.customer_email_outbox (approval_id, recipient, subject, body)
    values (
      v_approval.id,
      trim(v_message.from_email),
      case when coalesce(trim(v_message.subject), '') = '' then 'Northwind Supply Co. response'
        when lower(v_message.subject) like 're:%' then v_message.subject
        else 'Re: ' || v_message.subject end,
      trim(p_draft_reply)
    ) returning id into v_outbox_id;
  end if;

  update public.approvals
  set status = p_decision,
      draft_reply = trim(p_draft_reply),
      proposed_items = case when p_decision = 'approved' and v_approval.intent in ('rfq', 'purchase_order') then v_proposed_items else proposed_items end,
      total_amount = case when p_decision = 'approved' and v_approval.intent in ('rfq', 'purchase_order') then v_order_total else total_amount end,
      purchase_order_number = case when v_approval.intent = 'purchase_order' then coalesce(nullif(trim(p_purchase_order_number), ''), v_approval.purchase_order_number) else purchase_order_number end,
      reviewer = v_staff.id,
      reviewed_at = now(),
      review_notes = nullif(trim(coalesce(p_review_notes, '')), '')
  where id = p_approval_id;

  update public.inbound_messages set status = 'processed' where id = v_approval.message_id;

  insert into public.audit_log(actor, action, entity_type, entity_id, payload)
  values (
    v_staff.id,
    case when p_decision = 'approved' then 'approval_approved' else 'approval_rejected' end,
    'approval', p_approval_id,
    jsonb_build_object(
      'message_id', v_approval.message_id,
      'previous_draft_reply', v_approval.draft_reply,
      'reviewed_draft_reply', trim(p_draft_reply),
      'review_notes', nullif(trim(coalesce(p_review_notes, '')), ''),
      'decision', p_decision,
      'order_id', v_order_id,
      'email_outbox_id', v_outbox_id
    )
  );

  return jsonb_build_object(
    'approval_id', p_approval_id,
    'status', p_decision,
    'reviewer', v_staff.id,
    'order_id', v_order_id,
    'email_outbox_id', v_outbox_id
  );
end;
$$;

revoke all on function public.review_approval(text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.review_approval(text, text, text, text, jsonb, text) to authenticated;

-- Preserve the classified intent generated by the AI processor.
create or replace function public.finalize_ai_message_processing(
  p_run_id bigint,
  p_message_id text,
  p_message_status text,
  p_output jsonb,
  p_latency_ms integer,
  p_prompt_tokens integer,
  p_completion_tokens integer,
  p_audit_action text,
  p_audit_payload jsonb,
  p_approval jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_message_status text;
  v_run_status text;
  v_approval_id text;
begin
  if p_message_status not in ('processed', 'ignored') then raise exception 'invalid final message status'; end if;
  if p_audit_action not in ('inbound_message_analyzed', 'message_classified_as_spam') then raise exception 'invalid AI audit action'; end if;

  select status into v_message_status from public.inbound_messages where id = p_message_id for update;
  if not found then raise exception 'inbound message % not found', p_message_id; end if;
  if v_message_status not in ('new', 'needs_review') then
    raise exception 'message % is no longer eligible for processing (status: %)', p_message_id, v_message_status;
  end if;

  select status into v_run_status from public.agent_runs where id = p_run_id for update;
  if not found or v_run_status <> 'running' then raise exception 'agent run % is missing or no longer running', p_run_id; end if;

  if p_approval is not null then
    if p_approval->>'message_id' is distinct from p_message_id then raise exception 'approval message id does not match finalization message'; end if;
    v_approval_id := p_approval->>'id';
    if coalesce(v_approval_id, '') = '' then raise exception 'approval id is required'; end if;
    insert into public.approvals (id, message_id, intent, status, draft_reply, internal_summary, proposed_items, total_amount, purchase_order_number)
    values (
      v_approval_id, p_message_id,
      coalesce(nullif(p_approval->>'intent', ''), nullif(p_output #>> '{analysis,intent}', ''), 'other'),
      coalesce(p_approval->>'status', 'pending'), p_approval->>'draft_reply', p_approval->>'internal_summary',
      coalesce(p_approval->'proposed_items', '[]'::jsonb), nullif(p_approval->>'total_amount', '')::numeric,
      nullif(trim(p_approval->>'purchase_order_number'), '')
    );
  elsif p_message_status = 'processed' then
    raise exception 'processed customer messages require an approval record';
  end if;

  update public.inbound_messages set status = p_message_status where id = p_message_id;
  update public.agent_runs set output = p_output, status = 'ok', latency_ms = p_latency_ms,
    prompt_tokens = p_prompt_tokens, completion_tokens = p_completion_tokens, error = null where id = p_run_id;
  insert into public.audit_log(actor, action, entity_type, entity_id, payload)
  values ('ai_system', p_audit_action, 'inbound_message', p_message_id, coalesce(p_audit_payload, '{}'::jsonb));

  return jsonb_build_object('message_id', p_message_id, 'message_status', p_message_status,
    'agent_run_id', p_run_id, 'approval_id', v_approval_id);
end;
$$;

revoke all on function public.finalize_ai_message_processing(bigint,text,text,jsonb,integer,integer,integer,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.finalize_ai_message_processing(bigint,text,text,jsonb,integer,integer,integer,text,jsonb,jsonb) to service_role;
