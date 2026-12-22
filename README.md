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

1. Run `npm install`.
2. Copy `.env.example` to `.env.local`.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, and `NEXT_PUBLIC_SITE_URL` (for local development, `http://localhost:3000`).
4. Install the pinned SSR package and refresh the lockfile with `npm install`.
5. Ensure the SQL in `supabase/staff_auth_and_approval_review.sql` has been applied to the Supabase project.
6. Start the dashboard with `npm run dev`.


Keep `SUPABASE_SERVICE_ROLE_KEY` and `GROQ_API_KEY` server-side only. Never prefix either with `NEXT_PUBLIC_`, commit `.env.local`, or expose these values in browser code.

The dashboard uses cookie-backed staff sessions and the publishable/anon key. The auth callback uses the service-role key only on the server to link a verified Supabase Auth email to an existing `staff_users` record with the same email. The AI processing script also uses the service-role key for server-side processing. The service role bypasses RLS and must never be exposed to browser code or untrusted callers. The SQL migration removes anonymous read access to inbound messages and approvals.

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
5. Creates a pending approval with a draft response and internal review summary. It does not create an order, reserve inventory, issue a formal quote, or send an email.
6. Records the agent run and audit event.

Spam is marked ignored. Messages already processed or already associated with an approval are rejected to prevent duplicate processing. Freight charges, carrier acceptance, warehouse allocation, and delivery commitments remain unverified and require staff review.

This is an initial local-development workflow, not a production-ready endpoint. Before exposing processing to a browser or deploying it, implement staff authentication, authorization, request throttling, and protected server-side execution.

## Business-system design principles

- Database records and deterministic business rules are authoritative.
- AI may extract, classify, summarize and propose actions.
- Human approval is required for consequential customer-facing or financial actions.
- AI-generated outputs must be traceable to their source records and execution logs.
