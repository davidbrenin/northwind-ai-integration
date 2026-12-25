-- Make AI message finalization atomic and prevent duplicate approvals per inbound message.
create unique index if not exists approvals_message_id_unique
  on public.approvals (message_id);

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
  if p_message_status not in ('processed', 'ignored') then
    raise exception 'invalid final message status';
  end if;

  if p_audit_action not in ('inbound_message_analyzed', 'message_classified_as_spam') then
    raise exception 'invalid AI audit action';
  end if;

  select status into v_message_status
  from public.inbound_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'inbound message % not found', p_message_id;
  end if;

  if v_message_status not in ('new', 'needs_review') then
    raise exception 'message % is no longer eligible for processing (status: %)', p_message_id, v_message_status;
  end if;

  select status into v_run_status
  from public.agent_runs
  where id = p_run_id
  for update;

  if not found or v_run_status <> 'running' then
    raise exception 'agent run % is missing or no longer running', p_run_id;
  end if;

  if p_approval is not null then
    if p_approval->>'message_id' is distinct from p_message_id then
      raise exception 'approval message id does not match finalization message';
    end if;

    v_approval_id := p_approval->>'id';
    if coalesce(v_approval_id, '') = '' then
      raise exception 'approval id is required';
    end if;

    insert into public.approvals (
      id, message_id, intent, status, draft_reply, internal_summary, proposed_items, total_amount, purchase_order_number
    ) values (
      v_approval_id,
      p_message_id,
      coalesce(nullif(p_approval->>'intent', ''), nullif(p_output #>> '{analysis,intent}', ''), 'other'),
      coalesce(p_approval->>'status', 'pending'),
      p_approval->>'draft_reply',
      p_approval->>'internal_summary',
      coalesce(p_approval->'proposed_items', '[]'::jsonb),
      nullif(p_approval->>'total_amount', '')::numeric,
      nullif(trim(p_approval->>'purchase_order_number'), '')
    );
  elsif p_message_status = 'processed' then
    raise exception 'processed customer messages require an approval record';
  end if;

  update public.inbound_messages
  set status = p_message_status
  where id = p_message_id;

  update public.agent_runs
  set output = p_output,
      status = 'ok',
      latency_ms = p_latency_ms,
      prompt_tokens = p_prompt_tokens,
      completion_tokens = p_completion_tokens,
      error = null
  where id = p_run_id;

  insert into public.audit_log (
    actor, action, entity_type, entity_id, payload
  ) values (
    'ai_system',
    p_audit_action,
    'inbound_message',
    p_message_id,
    coalesce(p_audit_payload, '{}'::jsonb)
  );

  return jsonb_build_object(
    'message_id', p_message_id,
    'message_status', p_message_status,
    'agent_run_id', p_run_id,
    'approval_id', v_approval_id
  );
end;
$$;

revoke all on function public.finalize_ai_message_processing(bigint,text,text,jsonb,integer,integer,integer,text,jsonb,jsonb) from public;
revoke all on function public.finalize_ai_message_processing(bigint,text,text,jsonb,integer,integer,integer,text,jsonb,jsonb) from anon, authenticated;
grant execute on function public.finalize_ai_message_processing(bigint,text,text,jsonb,integer,integer,integer,text,jsonb,jsonb) to service_role;
