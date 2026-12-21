import fs from "node:fs";
import path from "node:path";

const read = (f: string): any =>
  JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed", f), "utf8"));

const a: any = read("seed-a.json");
const b: any = read("seed-b.json");
const c: any = read("seed-c.json");

const errors: string[] = [];

const dup = (arr: any[], key: string, label: string) => {
  const seen = new Set<string>();
  for (const r of arr) {
    const val = String(r[key]);
    if (seen.has(val)) errors.push(`${label}: duplicate ${key} ${val}`);
    seen.add(val);
  }
};

dup(a.staff_users, "id", "staff");
dup(a.products, "sku", "product");
dup(b.companies, "id", "company");
dup(b.contacts, "id", "contact");
dup(b.orders, "id", "order");
dup(c.inbound_messages, "id", "message");
dup(c.approvals, "id", "approval");
dup(c.policy_documents, "id", "doc");

const skus = new Map<string, any>(
  a.products.map((p: any): [string, any] => [p.sku, p])
);
const comps = new Map<string, any>(
  b.companies.map((x: any): [string, any] => [x.id, x])
);
const orders = new Map<string, any>(
  b.orders.map((o: any): [string, any] => [o.id, o])
);
const users = new Set<string>(
  a.staff_users.map((u: any): string => u.id)
);
const msgs = new Set<string>(
  c.inbound_messages.map((m: any): string => m.id)
);

for (const p of a.products as any[]) {
  if (!(p.cost < p.tier_a_price && p.tier_a_price < p.tier_b_price && p.tier_b_price < p.tier_c_price)) {
    errors.push(`price ordering failed ${p.sku}`);
  }
  if (!(p.moq >= 1)) errors.push(`moq < 1 ${p.sku}`);
}

for (const ct of b.contacts as any[]) {
  if (!comps.has(ct.company_id)) {
    errors.push(`contact ${ct.id} bad company ${ct.company_id}`);
  }
}

const primaryCount = new Map<string, number>();
for (const ct of b.contacts as any[]) {
  if (ct.is_primary) {
    primaryCount.set(ct.company_id, (primaryCount.get(ct.company_id) || 0) + 1);
  }
}
for (const [cid, n] of primaryCount) {
  if (n > 1) errors.push(`company ${cid} has ${n} primary contacts`);
}
for (const cid of comps.keys()) {
  if (!primaryCount.get(cid)) errors.push(`company ${cid} has no primary contact`);
}

const byOrder = new Map<string, any[]>();
for (const it of b.order_items as any[]) {
  if (!orders.has(it.order_id)) errors.push(`order_item bad order ${it.order_id}`);
  if (!skus.has(it.sku)) errors.push(`order_item bad sku ${it.sku}`);

  const expected = Math.round(it.quantity * it.unit_price * 100) / 100;
  if (Math.abs(expected - it.line_total) > 0.011) {
    errors.push(`line_total mismatch ${it.order_id} ${it.sku}`);
  }

  const o: any = orders.get(it.order_id);
  const prod: any = skus.get(it.sku);
  if (o && prod) {
    const comp: any = comps.get(o.company_id);
    const price =
      comp.price_tier === "A"
        ? prod.tier_a_price
        : comp.price_tier === "B"
        ? prod.tier_b_price
        : prod.tier_c_price;

    if (Math.abs(price - it.unit_price) > 0.011) {
      errors.push(`unit_price tier mismatch ${it.order_id} ${it.sku} expected ${price} got ${it.unit_price}`);
    }
  }

  const list = byOrder.get(it.order_id) || [];
  list.push(it);
  byOrder.set(it.order_id, list);
}

for (const o of b.orders as any[]) {
  const items = byOrder.get(o.id) || [];
  const sum = Math.round(items.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
  if (Math.abs(sum - o.total_amount) > 0.011) {
    errors.push(`order total mismatch ${o.id} expected ${sum} got ${o.total_amount}`);
  }
}

for (const m of c.inbound_messages as any[]) {
  if (m.assigned_to && !users.has(m.assigned_to)) {
    errors.push(`message ${m.id} bad user ${m.assigned_to}`);
  }
}

for (const ap of c.approvals as any[]) {
  if (!msgs.has(ap.message_id)) {
    errors.push(`approval ${ap.id} bad message ${ap.message_id}`);
  }

  const items = (ap.proposed_items || []) as any[];
  for (const it of items) {
    if (!skus.has(it.sku)) errors.push(`approval ${ap.id} bad sku ${it.sku}`);
  }

  const sum = Math.round(items.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
  if (Math.abs(sum - ap.total_amount) > 0.011) {
    errors.push(`approval ${ap.id} total mismatch expected ${sum} got ${ap.total_amount}`);
  }
}

if (errors.length) {
  console.error("Validation failed:\n" + errors.join("\n"));
  process.exit(1);
}

console.log("✓ Seed validation passed:", {
  staff: a.staff_users.length,
  products: a.products.length,
  companies: b.companies.length,
  contacts: b.contacts.length,
  orders: b.orders.length,
  order_items: b.order_items.length,
  messages: c.inbound_messages.length,
  approvals: c.approvals.length,
  policies: c.policy_documents.length,
});