import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const failure = new URL("/login?error=auth_callback", request.url);
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  let authError: Error | null = null;
  if (code) authError = (await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && ["invite","magiclink","email"].includes(type || "")) authError = (await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as "invite" | "magiclink" | "email" })).error;
  else return NextResponse.redirect(failure);
  if (authError) return NextResponse.redirect(failure);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;
  const subject = user?.id;
  const email = user?.email?.toLowerCase() || null;
  if (userError || !subject || !email || !user?.email_confirmed_at) return NextResponse.redirect(new URL("/login?error=email_unverified", request.url));
  const serviceUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceUrl && serviceKey) {
    const admin = createClient(serviceUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    await admin.from("staff_users").update({ auth_user_id: subject }).eq("email", email).is("auth_user_id", null);
  }
  return NextResponse.redirect(new URL("/", request.url));
}
