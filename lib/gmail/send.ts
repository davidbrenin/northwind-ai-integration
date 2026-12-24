import "server-only";
import { createClient } from "@supabase/supabase-js";

type OutboxRow = {
  id: number;
  approval_id: string;
  recipient: string;
  subject: string;
  body: string;
  status: "queued" | "sending" | "sent" | "failed" | "unknown";
  attempts: number;
};

export type EmailDeliveryResult = "sent" | "failed" | "unknown" | "not_ready" | "already_sent";

function getAdminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function cleanHeader(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

async function gmailAccessToken() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) return null;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Gmail authorization failed. Check the server-side OAuth configuration.");
  const result = await response.json() as { access_token?: string };
  if (!result.access_token) throw new Error("Gmail authorization returned no access token.");
  return result.access_token;
}

async function sendGmailMessage(row: OutboxRow) {
  const accessToken = await gmailAccessToken();
  const sender = process.env.GMAIL_SENDER_EMAIL;
  if (!accessToken || !sender) return { result: "not_ready" as const };

  const domain = sender.split("@")[1] || "localhost";
  const raw = [
    `From: Northwind Supply Co. <${cleanHeader(sender)}>`,
    `To: ${cleanHeader(row.recipient)}`,
    `Subject: ${cleanHeader(row.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    `Message-ID: <northwind-approval-${row.approval_id}@${cleanHeader(domain)}>`,
    "",
    row.body,
  ].join("\r\n");

  let response: Response;
  try {
    response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: Buffer.from(raw, "utf8").toString("base64url") }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { result: "unknown" as const };
  }

  if (response.ok) {
    const payload = await response.json() as { id?: string };
    return { result: "sent" as const, messageId: payload.id ?? null };
  }
  if (response.status >= 500) return { result: "unknown" as const };
  return { result: "failed" as const };
}

export async function sendApprovalEmail(approvalId: string): Promise<EmailDeliveryResult> {
  const admin = getAdminClient();
  if (!admin || !process.env.GMAIL_CLIENT_ID || !process.env.GMAIL_CLIENT_SECRET || !process.env.GMAIL_REFRESH_TOKEN || !process.env.GMAIL_SENDER_EMAIL) {
    return "not_ready";
  }

  const { data: existing, error: lookupError } = await admin
    .from("customer_email_outbox")
    .select("id,approval_id,recipient,subject,body,status,attempts")
    .eq("approval_id", approvalId)
    .maybeSingle();
  if (lookupError || !existing) return "failed";
  const row = existing as OutboxRow;
  if (row.status === "sent") return "already_sent";
  if (row.status !== "queued" && row.status !== "failed") return row.status === "unknown" ? "unknown" : "failed";

  const { data: claimed, error: claimError } = await admin
    .from("customer_email_outbox")
    .update({ status: "sending", attempts: row.attempts + 1, last_error: null })
    .eq("id", row.id)
    .eq("status", row.status)
    .select("id")
    .maybeSingle();
  if (claimError || !claimed) return "unknown";

  let delivery: Awaited<ReturnType<typeof sendGmailMessage>>;
  try {
    delivery = await sendGmailMessage(row);
  } catch {
    await admin.from("customer_email_outbox").update({
      status: "failed",
      last_error: "Gmail authorization or message preparation failed. Check the server-side configuration.",
    }).eq("id", row.id).eq("status", "sending");
    return "failed";
  }
  if (delivery.result === "not_ready") return "not_ready";
  if (delivery.result === "sent") {
    const { error } = await admin.from("customer_email_outbox").update({
      status: "sent",
      gmail_message_id: delivery.messageId,
      sent_at: new Date().toISOString(),
      last_error: null,
    }).eq("id", row.id).eq("status", "sending");
    return error ? "unknown" : "sent";
  }

  await admin.from("customer_email_outbox").update({
    status: delivery.result,
    last_error: delivery.result === "unknown"
      ? "Gmail delivery outcome could not be confirmed. Check the mailbox before retrying."
      : "Gmail rejected the message. Check the OAuth and sender configuration before retrying.",
  }).eq("id", row.id).eq("status", "sending");
  return delivery.result;
}
