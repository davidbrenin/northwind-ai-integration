import { requestLoginLink } from "@/app/login/actions";

export const instant = false;

const messages: Record<string,string> = {
  configuration: "Supabase is not configured. Check the local environment variables.",
  invalid_email: "Enter a valid email address.",
  send_failed: "The sign-in email could not be sent. Check Supabase Auth logs or try again later.",
  not_staff: "This account is not linked to a Northwind staff profile.",
  email_unverified: "Verify your email address before continuing.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const params = await searchParams;
  return <main className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-5 py-10"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#123b35] text-lg font-bold text-white">N</div>
    <p className="mt-7 text-xs font-bold uppercase tracking-[0.16em] text-[#24745e]">Northwind Operations</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Staff sign in</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Enter your invited staff email. We’ll send a secure, one-time sign-in link.</p>
    {params.sent ? <p className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">If the address is registered, a sign-in link has been sent. Check your inbox.</p> : null}
    {params.error ? <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{messages[params.error] || "Sign-in failed."}</p> : null}
    <form action={requestLoginLink} className="mt-6 space-y-4"><label className="block text-xs font-semibold text-slate-700" htmlFor="email">Work email</label><input id="email" name="email" type="email" required autoComplete="email" className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-[#24745e] focus:ring-2 focus:ring-[#24745e]/15" placeholder="you@company.com" /><button className="w-full rounded-lg bg-[#123b35] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1b5549]">Email me a sign-in link</button></form>
    <p className="mt-5 text-xs leading-5 text-slate-400">Access is limited to email addresses linked to Northwind staff records.</p>
  </section></main>;
}
