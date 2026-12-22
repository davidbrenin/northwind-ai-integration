-- Run once against the Northwind Supabase project.
-- Staff identity is linked only after Supabase confirms the email address.
drop policy if exists "Northwind demo public read" on public.approvals;
drop policy if exists "Northwind demo public read" on public.inbound_messages;
drop policy if exists "Northwind demo public read" on public.companies;
drop policy if exists "Northwind demo public read" on public.orders;
drop policy if exists "Northwind demo public read" on public.products;
revoke all on table public.approvals, public.inbound_messages, public.staff_users, public.audit_log, public.companies, public.orders, public.products from anon;
grant select on table public.approvals, public.inbound_messages, public.staff_users, public.audit_log, public.companies, public.orders, public.products to authenticated;
grant update on table public.approvals, public.inbound_messages to authenticated;
grant insert on table public.audit_log to authenticated;
grant usage, select on sequence public.audit_log_id_seq to authenticated;

drop policy if exists "staff can read own profile" on public.staff_users;
create policy "staff can read own profile" on public.staff_users for select to authenticated using (auth_user_id = (select auth.uid()));

drop policy if exists "staff can read approvals" on public.approvals;
create policy "staff can read approvals" on public.approvals for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));
drop policy if exists "reviewers can update pending approvals" on public.approvals;
create policy "reviewers can update pending approvals" on public.approvals for update to authenticated
using (status = 'pending' and exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid()) and s.role in ('owner','sales_manager')))
with check (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid()) and s.role in ('owner','sales_manager')));

drop policy if exists "staff can read inbound messages" on public.inbound_messages;
create policy "staff can read inbound messages" on public.inbound_messages for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));
drop policy if exists "reviewers can update inbound messages" on public.inbound_messages;
create policy "reviewers can update inbound messages" on public.inbound_messages for update to authenticated
using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid()) and s.role in ('owner','sales_manager')))
with check (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid()) and s.role in ('owner','sales_manager')));

drop policy if exists "staff can read audit log" on public.audit_log;
create policy "staff can read audit log" on public.audit_log for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));
drop policy if exists "reviewers can append audit log" on public.audit_log;
create policy "reviewers can append audit log" on public.audit_log for insert to authenticated with check (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid()) and s.role in ('owner','sales_manager')));

drop policy if exists "staff can read companies" on public.companies;
create policy "staff can read companies" on public.companies for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));
drop policy if exists "staff can read orders" on public.orders;
create policy "staff can read orders" on public.orders for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));
drop policy if exists "staff can read products" on public.products;
create policy "staff can read products" on public.products for select to authenticated using (exists (select 1 from public.staff_users s where s.auth_user_id = (select auth.uid())));

create or replace function public.review_approval(p_approval_id text, p_decision text, p_draft_reply text, p_review_notes text default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare v_staff public.staff_users%rowtype; v_approval public.approvals%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid decision'; end if;
  if length(trim(coalesce(p_draft_reply,''))) = 0 then raise exception 'draft reply is required'; end if;
  select * into v_staff from public.staff_users where auth_user_id = auth.uid();
  if not found or v_staff.role not in ('owner','sales_manager') then raise exception 'staff reviewer role required'; end if;
  select * into v_approval from public.approvals where id = p_approval_id for update;
  if not found then raise exception 'approval not found'; end if;
  if v_approval.status <> 'pending' then raise exception 'approval already reviewed'; end if;
  update public.approvals set status=p_decision, draft_reply=trim(p_draft_reply), reviewer=v_staff.id, reviewed_at=now(), review_notes=nullif(trim(coalesce(p_review_notes,'')),'') where id=p_approval_id;
  update public.inbound_messages set status='processed' where id=v_approval.message_id;
  insert into public.audit_log(actor,action,entity_type,entity_id,payload) values (
    v_staff.id, case when p_decision='approved' then 'approval_approved' else 'approval_rejected' end, 'approval', p_approval_id,
    jsonb_build_object('message_id',v_approval.message_id,'previous_draft_reply',v_approval.draft_reply,'reviewed_draft_reply',trim(p_draft_reply),'review_notes',nullif(trim(coalesce(p_review_notes,'')),''),'decision',p_decision)
  );
  return jsonb_build_object('approval_id',p_approval_id,'status',p_decision,'reviewer',v_staff.id);
end; $$;
revoke all on function public.review_approval(text,text,text,text) from public;
grant execute on function public.review_approval(text,text,text,text) to authenticated;
