import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

const read = (f: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed", f), "utf8"));
const a = read("seed-a.json");
const b = read("seed-b.json");
const c = read("seed-c.json");

const orderItems = (b.order_items ?? []).map(({ id, ...rest }: any) => rest);
const quoteItemTables = ["quote_items", "quotes", "crm_notes"];

async function upsert(table: string, rows: any[], onConflict?: string) {
  if (!rows?.length) return console.log(`skip ${table}`);
  const { error } = await supabase.from(table).upsert(rows, onConflict ? { onConflict } : undefined);
  if (error) {
    console.error(`✗ ${table}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✓ ${table}: ${rows.length}`);
}

async function main() {
  await upsert("staff_users", a.staff_users, "id");
  await upsert("companies", b.companies, "id");
  await upsert("contacts", b.contacts, "id");
  await upsert("products", a.products, "sku");
  await upsert("orders", b.orders, "id");

  // order_items has a bigserial PK — clear first for idempotent re-seeding
  if (b.orders?.length) {
    await supabase.from("order_items").delete().in("order_id", b.orders.map((o: any) => o.id));
  }
  await upsert("order_items", orderItems);

  await upsert("inbound_messages", c.inbound_messages, "id");
  await upsert("approvals", c.approvals, "id");
  await upsert("policy_documents", c.policy_documents, "id");

  console.log("Seed complete.");
}

main();