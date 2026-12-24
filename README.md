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

The Gmail OAuth refresh token must have the Gmail API `gmail.send` scope. Keep every Gmail OAuth value server-side; never add a `NEXT_PUBLIC_` prefix. Use a sender address authorized by the connected Gmail account.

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

When an authorized employee approves an RFQ, they can edit the proposed quantities and prices in the review form. The `review_approval` database function rechecks the customer account, current tier prices, product activity, MOQ, hazmat flag, and available stock under database locks. If checks pass, the same transaction creates the order and order items, decrements inventory, records the approval, and queues the approved reply. Non-RFQ approvals queue the reply without creating an order. Rejections do not send email. Product/account/pricing blockers leave the approval pending and do not change inventory.

After the transaction commits, the server sends the queued reply through Gmail. If Gmail is unavailable or rejects the message, the order and inventory transaction remains committed and the email stays queued/failed for staff retry. If the Gmail API outcome is uncertain, the outbox marks it `unknown`; staff should check the mailbox before taking any retry action to avoid a duplicate customer email.

Spam is marked ignored. Messages already processed or already associated with an approval are rejected to prevent duplicate processing. Freight charges, carrier acceptance, warehouse allocation, and delivery commitments remain unverified and require staff review.

Message analysis remains a local CLI workflow, not a production-ready ingestion endpoint. Before automating inbox intake or deploying processing, implement a protected job runner, request throttling, and operational monitoring.

## Business-system design principles

- Database records and deterministic business rules are authoritative.
- AI may extract, classify, summarize and propose actions.
- Human approval is required for consequential customer-facing or financial actions.
- AI-generated outputs must be traceable to their source records and execution logs.
