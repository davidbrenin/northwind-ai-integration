# Northwind AI Integration

An AI-assisted B2B operations workspace for a fictional wholesale distributor. The system brings customer messages, approvals, quotes, orders, inventory, account context and AI execution records into one operational application.

## Current application

- Next.js 16 App Router dashboard.
- Cookie-backed Supabase SSR authentication for invited staff.
- Staff-only access to customer messages and approval records, enforced with database RLS.
- Editable AI response drafts with atomic approve/reject decisions and audit logging.
- Operational overview for inbound messages, pending approvals, orders, inventory and customer accounts.
- Explicit database query error states rather than fabricated fallback metrics.
- Controlled message-intake analysis using Groq's `openai/gpt-oss-120b` model and strict JSON Schema output.

## Local setup

1. Run `npm install` (this installs the pinned SSR dependency and updates `package-lock.json`).
2. Copy `.env.example` to `.env.local`.
3. Set the Supabase, Groq, and site URL values. Configure the Gmail OAuth client ID, client secret, refresh token, and sender mailbox for the account that should send approved replies.
4. Apply `supabase/staff_auth_and_approval_review.sql`, then `supabase/customer_approval_workflows.sql` to the Supabase project. The latter expects the existing Northwind tables, including `orders`, `order_items`, `products`, `contacts`, and `companies`.
5. Start the dashboard with `npm run dev`.


Keep `SUPABASE_SERVICE_ROLE_KEY` and `GROQ_API_KEY` server-side only. Never prefix either with `NEXT_PUBLIC_`, commit `.env.local`, or expose these values in browser code.

The dashboard uses cookie-backed staff sessions and the publishable/anon key. The auth callback uses the service-role key only on the server to link a verified Supabase Auth email to an existing `staff_users` record with the same email. The AI processor and Gmail delivery helper also use server-side credentials. The service role bypasses RLS and must never be exposed to browser code or untrusted callers. The SQL migration removes anonymous read access to inbound messages and approvals.

The Gmail OAuth refresh token must have the Gmail API `gmail.send` and `gmail.readonly` scopes. Keep every Gmail OAuth value server-side; never add a `NEXT_PUBLIC_` prefix. Use a sender address authorized by the connected Gmail account.

## Seed data

- Run `npm run validate:seed` to validate the local JSON seed files.
- Run `npm run seed` only against a development database after reviewing the seed script and target project.

The seed data is fictional demonstration data. Do not replace it with real customer records until retention and broader operational controls are reviewed.

## AI message processing

Add `GROQ_API_KEY` to `.env.local`, then process one unprocessed message by its ID:

```powershell
npm run ai:process -- MSG-3012
```

The current pipeline:

1. Loads the message, matches a customer by exact contact email, and retrieves that account, active product catalog and policy documents.
2. Sends the untrusted customer message and read-only context to Groq's `openai/gpt-oss-120b` model for strict-schema intent and entity extraction.
3. Calculates tier pricing in application code. The model does not set prices or totals.
4. Checks account status, product activity, MOQ, recorded stock and hazmat flags deterministically.
5. Creates a pending approval with a draft response, classified intent, proposed line items, and internal review summary. It does not create an order or send an email before staff approval.
6. Records the agent run and audit event.

When an authorized employee approves an RFQ, the application rechecks the customer account and tier pricing, records the approved quote, and queues the reply. This does not create an order or reserve inventory. A customer message is treated as a purchase order only when it places an order and includes an actual PO number. Staff must confirm the PO number and proposed items. The `review_approval` database function then checks the account, current tier prices, product activity, MOQ, hazmat flag, and available stock under database locks. If checks pass, the same transaction creates the order and order items, decrements inventory, records the approval, and queues the order confirmation. Other approved message types send the reviewed reply without creating an order. Rejections do not send email. Account or product blockers leave the approval pending and do not change inventory.

After the transaction commits, the server sends the queued reply through Gmail. If Gmail is unavailable or rejects the message, the order and inventory transaction remains committed and the email stays queued/failed for staff retry. If the Gmail API outcome is uncertain, the outbox marks it `unknown`; staff should check the mailbox before taking any retry action to avoid a duplicate customer email.

Spam is marked ignored. Messages already processed or already associated with an approval are rejected to prevent duplicate processing. Freight charges, carrier acceptance, warehouse allocation, and delivery commitments remain unverified and require staff review.

### Local Gmail inbox intake

Run the inbox worker in a separate terminal while the dashboard is in use:

```powershell
npm run gmail:watch
```

The worker checks Gmail every 60 seconds by default, imports messages matching `GMAIL_INBOX_QUERY`, and runs the existing AI workflow on new or unprocessed messages. By default it only checks messages with the Gmail label `Northwind-AI-Intake`; create that label and apply it only to messages you want the AI to process. The dashboard shows the original workspace history by default; use **Show Gmail intake** to view imported messages and their pending proposals. It uses a stable ID derived from the Gmail message ID, so polling does not create duplicate inbound rows or approvals. Use `npm run gmail:watch -- --once` for a single check. Change `GMAIL_POLL_INTERVAL_SECONDS` or `GMAIL_INBOX_QUERY` in `.env.local` to adjust polling.

If the refresh token was previously authorized only for sending, Google will reject inbox reads. Reconnect the OAuth client and issue a refresh token with both Gmail `gmail.readonly` and `gmail.send` scopes. The worker does not mark messages read or delete them. It only creates pending proposals; staff approval is still required before sending a reply or creating an RFQ order.

The worker is a local process and stops when its terminal or computer stops. Before deployment, move it to a protected, supervised job runner, add request throttling and operational monitoring, and configure production OAuth redirect URLs and secrets.

## Business-system design principles

- Database records and deterministic business rules are authoritative.
- AI may extract, classify, summarize and propose actions.
- Human approval is required for consequential customer-facing or financial actions.
- AI-generated outputs must be traceable to their source records and execution logs.
