import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

dotenv.config({ path: ".env.local" });

import { createClient } from "@supabase/supabase-js";

const pollIntervalMs = Math.max(15, Number(process.env.GMAIL_POLL_INTERVAL_SECONDS || 60)) * 1000;
const gmailQuery = process.env.GMAIL_INBOX_QUERY || "in:inbox label:Northwind-AI-Intake";
const pageSize = 100;
const maxPagesPerPoll = 10;

type GmailMessage = {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
};

type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: GmailPart[];
};

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required in .env.local.`);
  return value;
}

async function getAccessToken() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: required("GMAIL_CLIENT_ID"),
      client_secret: required("GMAIL_CLIENT_SECRET"),
      refresh_token: required("GMAIL_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) {
      throw new Error("Gmail authorization failed. Reconnect Google with Gmail read and send permissions.");
    }
    throw new Error(`Gmail token request failed with HTTP ${response.status}.`);
  }
  const data = await response.json() as { access_token?: string };
  if (!data.access_token) throw new Error("Gmail authorization returned no access token.");
  return data.access_token;
}

async function gmailGet<T>(path: string, accessToken: string) {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("Gmail denied inbox access. Reconnect Google with the Gmail readonly scope as well as Gmail send.");
    }
    throw new Error(`Gmail API request failed with HTTP ${response.status}.`);
  }
  return await response.json() as T;
}

function decodeBase64Url(value: string | undefined) {
  if (!value) return "";
  return Buffer.from(value, "base64url").toString("utf8");
}

function findBody(part: GmailPart | undefined): { plain: string; html: string } {
  if (!part) return { plain: "", html: "" };
  const own = decodeBase64Url(part.body?.data);
  if (!part.parts?.length) {
    return {
      plain: part.mimeType === "text/plain" ? own : "",
      html: part.mimeType === "text/html" ? own : "",
    };
  }
  return part.parts.reduce((result, child) => {
    const nested = findBody(child);
    return { plain: result.plain || nested.plain, html: result.html || nested.html };
  }, { plain: "", html: "" });
}

function htmlToText(html: string) {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(?:p|div|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getHeader(part: GmailPart | undefined, name: string) {
  return part?.headers?.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value || "";
}

function parseSender(value: string) {
  const email = value.match(/<\s*([^<>\s]+@[^<>\s]+)\s*>/)?.[1]
    || value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]
    || "";
  const name = value.replace(/<[^>]*>/g, "").replace(/^\s*["']|["']\s*$/g, "").trim();
  return { email: email.toLowerCase(), name: name && name !== email ? name : null };
}

function processMessage(messageId: string) {
  const result = spawnSync(process.execPath, [
    resolve("node_modules/tsx/dist/cli.mjs"),
    resolve("scripts/process-message.ts"),
    messageId,
  ], { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`AI processing exited with status ${result.status ?? "unknown"}.`);
}

async function pollInbox() {
  const token = await getAccessToken();
  const senderMailbox = required("GMAIL_SENDER_EMAIL");
  const query = `${gmailQuery} -from:${senderMailbox}`;
  const messages: { id: string }[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPagesPerPoll; page += 1) {
    const params = new URLSearchParams({ q: query, maxResults: String(pageSize) });
    if (pageToken) params.set("pageToken", pageToken);
    const result = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(`messages?${params}`, token);
    messages.push(...(result.messages || []));
    pageToken = result.nextPageToken;
    if (!pageToken) break;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL is required in .env.local.");
  const supabase = createClient(supabaseUrl, required("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let processed = 0;
  let failed = 0;
  for (const listed of messages) {
    const id = `GMAIL-${listed.id}`;
    const { data: existing, error: lookupError } = await supabase
      .from("inbound_messages")
      .select("id,status")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (!existing) {
      const mail = await gmailGet<GmailMessage>(`messages/${encodeURIComponent(listed.id)}?format=full`, token);
      const part = mail.payload;
      const sender = parseSender(getHeader(part, "From"));
      if (!sender.email) {
        console.warn(`Skipping Gmail message ${listed.id}: sender address could not be read.`);
        continue;
      }
      const body = findBody(part);
      const text = (body.plain || htmlToText(body.html) || mail.snippet || "").slice(0, 100_000);
      const receivedAt = mail.internalDate ? new Date(Number(mail.internalDate)).toISOString() : new Date().toISOString();
      const { error: insertError } = await supabase.from("inbound_messages").insert({
        id,
        from_name: sender.name,
        from_email: sender.email,
        subject: getHeader(part, "Subject").replace(/[\r\n]+/g, " ").slice(0, 500) || "(no subject)",
        body: text,
        received_at: receivedAt,
        status: "new",
      });
      if (insertError && insertError.code !== "23505") throw insertError;
    }

    const { data: current, error: statusError } = await supabase
      .from("inbound_messages")
      .select("status")
      .eq("id", id)
      .maybeSingle();
    if (statusError) throw statusError;
    if (!current || !["new", "needs_review"].includes(current.status)) continue;
    try {
      processMessage(id);
      processed += 1;
    } catch (error) {
      failed += 1;
      console.error(`AI processing failed for Gmail message ${listed.id}: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }
  console.log(`Inbox check complete: ${messages.length} messages found, ${processed} processed, ${failed} failed.`);
}

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.SUPABASE_URL) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL is required in .env.local.");
  }
  required("SUPABASE_SERVICE_ROLE_KEY");
  required("GROQ_API_KEY");
  required("GMAIL_CLIENT_ID");
  required("GMAIL_CLIENT_SECRET");
  required("GMAIL_REFRESH_TOKEN");
  required("GMAIL_SENDER_EMAIL");
  const once = process.argv.includes("--once");
  do {
    try {
      await pollInbox();
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Inbox check failed.");
    }
    if (!once) await new Promise((done) => setTimeout(done, pollIntervalMs));
  } while (!once);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Gmail inbox worker failed.");
  process.exitCode = 1;
});
