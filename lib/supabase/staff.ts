import "server-only";
import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type StaffUser = { id: string; name: string; email: string; role: string };

export async function getStaffContext() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/login?error=configuration");
  const { data, error: claimsError } = await supabase.auth.getClaims();
  const subject = data?.claims?.sub;
  if (claimsError || typeof subject !== "string") redirect("/login");
  const { data: staff, error } = await supabase.from("staff_users").select("id,name,email,role").eq("auth_user_id", subject).maybeSingle();
  if (error || !staff) redirect("/login?error=not_staff");
  return { supabase, staff: staff as StaffUser };
}
