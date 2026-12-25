"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/supabase/staff";
import { sendApprovalEmail } from "@/lib/gmail/send";

export async function submitApprovalReview(formData: FormData) {
  const id = String(formData.get("approval_id") || "");
  const decision = String(formData.get("decision") || "");
  const draft = String(formData.get("draft_reply") || "").trim();
  const notes = String(formData.get("review_notes") || "").trim();
  const purchaseOrderNumber = String(formData.get("purchase_order_number") || "").trim();
  if (!id || !["approved", "rejected"].includes(decision) || !draft) redirect(`/approvals/${encodeURIComponent(id)}?error=invalid`);
  const itemCount = decision === "approved" ? Number(formData.get("item_count") || 0) : 0;
  if (!Number.isInteger(itemCount) || itemCount < 0 || itemCount > 50) redirect(`/approvals/${encodeURIComponent(id)}?error=invalid`);
  let proposedItems: Array<{ sku: string; quantity: number; unit_price: number }> | null = null;
  if (itemCount > 0) {
    proposedItems = [];
    for (let index = 0; index < itemCount; index += 1) {
      const sku = String(formData.get(`item_sku_${index}`) || "").trim().toUpperCase();
      const quantity = Number(formData.get(`item_quantity_${index}`));
      const unitPrice = Number(formData.get(`item_price_${index}`));
      if (!sku || !Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        redirect(`/approvals/${encodeURIComponent(id)}?error=invalid`);
      }
      proposedItems.push({ sku, quantity, unit_price: unitPrice });
    }
  }
  const { supabase } = await getStaffContext();
  const { data, error } = await supabase.rpc("review_approval", {
    p_approval_id: id,
    p_decision: decision,
    p_draft_reply: draft,
    p_review_notes: notes || null,
    p_proposed_items: proposedItems,
    p_purchase_order_number: purchaseOrderNumber || null,
  });
  if (error) {
    const manualReview = error.message.startsWith("manual review required:");
    const code = error.message.includes("already reviewed") ? "already_reviewed" : manualReview ? "manual_review" : "review_failed";
    const detail = manualReview ? `&detail=${encodeURIComponent(error.message.slice(24, 224))}` : "";
    redirect(`/approvals/${encodeURIComponent(id)}?error=${code}${detail}`);
  }
  const result = data as { email_outbox_id?: number | null; order_id?: string | null } | null;
  let email = "not_sent";
  if (decision === "approved" && result?.email_outbox_id) {
    try { email = await sendApprovalEmail(id); }
    catch { email = "unknown"; }
  }
  revalidatePath("/"); revalidatePath("/approvals"); revalidatePath(`/approvals/${id}`);
  redirect(`/approvals/${id}?success=${decision}&email=${email}&order=${encodeURIComponent(result?.order_id || "")}`);
}

export async function retryApprovalEmail(formData: FormData) {
  const id = String(formData.get("approval_id") || "");
  if (!id) redirect("/?error=invalid");
  const { staff } = await getStaffContext();
  if (!["owner", "sales_manager"].includes(staff.role)) redirect(`/approvals/${encodeURIComponent(id)}?error=forbidden`);
  let email = "failed";
  try { email = await sendApprovalEmail(id); }
  catch { email = "unknown"; }
  revalidatePath(`/approvals/${id}`);
  redirect(`/approvals/${encodeURIComponent(id)}?email=${email}`);
}
