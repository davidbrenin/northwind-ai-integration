# Northwind AI Integration

An AI-assisted B2B operations workspace for a fictional wholesale distributor. The system brings customer messages, approvals, quotes, orders, inventory, account context and AI execution records into one operational application.

## Current application

- Next.js 16 App Router dashboard.
- Server-side Supabase reads using the anon/public key.
- Operational overview for inbound messages, pending approvals, orders, inventory and customer accounts.
- Explicit database query error states rather than fabricated fallback metrics.

## Local setup

1. Run npm install.
2. Copy .env.example to .env.local.
3. Set SUPABASE_URL and SUPABASE_ANON_KEY to the project URL and anon/public key from Supabase.
4. Start the app with npm run dev.

Never put the Supabase service-role key in browser code or expose it through a NEXT_PUBLIC_ variable. The dashboard currently uses the anon key, so Supabase Row Level Security (RLS) must be enabled and correctly configured before the app is exposed to real customer data or deployed publicly. Authentication and role-based access controls are required before production use.

## Seed data

- Run npm run validate:seed to validate the local JSON seed files.
- Run npm run seed only against a development database after reviewing the seed script and target project.

The seed data is fictional demonstration data. Do not replace it with real customer records until authentication, authorization, retention and audit controls are in place.

## Business-system design principles

- Database records and deterministic business rules are authoritative.
- AI may extract, classify, summarize and propose actions.
- Human approval is required for consequential customer-facing or financial actions.
- AI-generated outputs must be traceable to their source records and execution logs.
