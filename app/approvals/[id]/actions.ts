"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/supabase/staff";

export async function submitApprovalReview(formData: FormData) {
  const id = String(formData.get("approval_id") || "");
  const decision = String(formData.get("decision") || "");
  const draft = String(formData.get("draft_reply") || "").trim();
  const notes = String(formData.get("review_notes") || "").trim();
  if (!id || !["approved","rejected"].includes(decision) || !draft) redirect(`/approvals/${encodeURIComponent(id)}?error=invalid`);
  const { supabase } = await getStaffContext();
  const { error } = await supabase.rpc("review_approval", { p_approval_id: id, p_decision: decision, p_draft_reply: draft, p_review_notes: notes || null });
  if (error) redirect(`/approvals/${encodeURIComponent(id)}?error=${error.message.includes("already reviewed") ? "already_reviewed" : "review_failed"}`);
  revalidatePath("/"); revalidatePath("/approvals"); revalidatePath(`/approvals/${id}`);
  redirect(`/approvals/${id}?success=${decision}`);
}
