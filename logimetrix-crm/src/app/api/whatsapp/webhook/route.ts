import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseQuickReplyStatus(text: string): {
  statusHint: string | null;
  logType: string;
} {
  const normalized = text.trim().toLowerCase();
  if (/\b(done|complete|completed|finished)\b/.test(normalized)) {
    return { statusHint: "Complete", logType: "status_update" };
  }
  if (/\b(in progress|working on it|started|wip)\b/.test(normalized)) {
    return { statusHint: "In Progress", logType: "status_update" };
  }
  if (/\b(help|blocked|stuck|need help|issue)\b/.test(normalized)) {
    return { statusHint: "Awaiting Feedback", logType: "alert" };
  }
  return { statusHint: null, logType: "status_update" };
}

// Meta Cloud API Webhook Verification Handshake
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode") ?? "";
  const token = searchParams.get("hub.verify_token") ?? "";
  const challenge = searchParams.get("hub.challenge") ?? "";

  const setting = await db.setting.findUnique({
    where: { key: "wa_verify_token" },
  });
  const expectedToken = setting?.value?.trim() ?? "";

  if (
    mode === "subscribe" &&
    expectedToken &&
    token &&
    constantTimeEquals(token, expectedToken)
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed. Check wa_verify_token in WhatsApp Configuration." },
    { status: 403 }
  );
}

interface MetaWebhookMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  document?: { id?: string; filename?: string; mime_type?: string; caption?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  interactive?: {
    button_reply?: { title?: string; id?: string };
    list_reply?: { title?: string; id?: string };
  };
}

async function resolveEntityByPhone(phone: string): Promise<{ entityType: string; entityId: string }> {
  const digits = phone.replace(/[^\d]/g, "");
  const tail = digits.slice(-10);
  if (tail.length >= 7) {
    const lead = await db.lead.findFirst({
      where: { phone: { contains: tail } },
      select: { id: true },
    });
    if (lead) return { entityType: "lead", entityId: lead.id };

    const customer = await db.customer.findFirst({
      where: { phone: { contains: tail } },
      select: { id: true },
    });
    if (customer) return { entityType: "customer", entityId: customer.id };
  }
  return { entityType: "whatsapp", entityId: phone || "unknown" };
}

async function buildWhatsAppReport(kind: "sales" | "leads" | "overdue"): Promise<string> {
  if (kind === "sales") {
    const invoices = await db.invoice.findMany({
      select: { total: true, amountPaid: true, status: true },
    });
    const totalBilled = invoices.reduce((s, i) => s + i.total, 0);
    const collected = invoices.reduce((s, i) => s + i.amountPaid, 0);
    const balance = Math.max(0, totalBilled - collected);
    return [
      "*Logimetrix CRM — Sales Report*",
      `Total Invoices: ${invoices.length}`,
      `Total Billed: ₹${totalBilled.toLocaleString("en-IN")}`,
      `Collected: ₹${collected.toLocaleString("en-IN")}`,
      `Outstanding: ₹${balance.toLocaleString("en-IN")}`,
    ].join("\n");
  }
  if (kind === "leads") {
    const [total, active, converted, agg] = await Promise.all([
      db.lead.count(),
      db.lead.count({ where: { isLost: false, isJunk: false, convertedAt: null } }),
      db.lead.count({ where: { convertedAt: { not: null } } }),
      db.lead.aggregate({
        where: { isLost: false, isJunk: false, convertedAt: null },
        _sum: { value: true },
      }),
    ]);
    return [
      "*Logimetrix CRM — Leads Report*",
      `Total Leads: ${total}`,
      `Active Pipeline: ${active} (₹${(agg._sum.value ?? 0).toLocaleString("en-IN")})`,
      `Converted: ${converted}`,
    ].join("\n");
  }
  const now = new Date();
  const overdue = await db.invoice.findMany({
    where: {
      status: { notIn: ["Paid", "Cancelled"] },
      dueDate: { lt: now },
    },
    select: { number: true, total: true, amountPaid: true },
    take: 5,
  });
  const totalDue = overdue.reduce((s, i) => s + Math.max(0, i.total - i.amountPaid), 0);
  const lines = overdue.map(
    (i) => `• ${i.number}: ₹${Math.max(0, i.total - i.amountPaid).toLocaleString("en-IN")}`
  );
  return [
    "*Logimetrix CRM — Overdue Invoices*",
    `Count: ${overdue.length} | Total Due: ₹${totalDue.toLocaleString("en-IN")}`,
    ...(lines.length ? lines : ["No overdue invoices."]),
  ].join("\n");
}

async function sendWhatsAppReply(to: string, text: string) {
  const settings = await db.setting.findMany({
    where: { key: { in: ["wa_phone_number_id", "wa_access_token"] } },
  });
  const phoneId = settings.find((s) => s.key === "wa_phone_number_id")?.value?.trim();
  const token = settings.find((s) => s.key === "wa_access_token")?.value?.trim();

  await db.whatsAppLog.create({
    data: {
      direction: "outbound",
      type: "report",
      recipient: to,
      body: text,
      status: phoneId && token ? "sent" : "logged_only",
    },
  });

  if (!phoneId || !token) return;
  await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  }).catch(() => {});
}

interface MetaWebhookPayload {
  object?: string;
  entry?: {
    changes?: {
      value?: {
        messages?: MetaWebhookMessage[];
      };
    }[];
  }[];
}

// Meta Cloud API Webhook Receiver
export async function POST(req: Request) {
  const rawBody = await req.text();

  const secretSetting = await db.setting.findUnique({
    where: { key: "wa_app_secret" },
  });
  const appSecret = secretSetting?.value?.trim() ?? "";

  if (appSecret) {
    const signatureHeader = req.headers.get("x-hub-signature-256") ?? "";
    const expectedSig =
      "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");

    if (!signatureHeader || !constantTimeEquals(signatureHeader, expectedSig)) {
      return NextResponse.json(
        { error: "Invalid webhook HMAC-SHA256 signature." },
        { status: 401 }
      );
    }
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  let processed = 0;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        const from = msg.from ?? "Unknown";
        const text =
          msg.text?.body ??
          msg.button?.text ??
          msg.interactive?.button_reply?.title ??
          msg.interactive?.list_reply?.title ??
          msg.document?.caption ??
          msg.image?.caption ??
          `[${msg.type ?? "message"}]`;

        // 1. Store media/document attachments
        if ((msg.type === "document" && msg.document?.id) || (msg.type === "image" && msg.image?.id)) {
          const target = await resolveEntityByPhone(from);
          const media = msg.type === "document" ? msg.document! : msg.image!;
          const fileName =
            msg.type === "document"
              ? msg.document?.filename || `whatsapp-doc-${media.id}`
              : `whatsapp-image-${media.id}.jpg`;
          await db.attachment.create({
            data: {
              entityType: target.entityType,
              entityId: target.entityId,
              fileName,
              fileUrl: `meta://media/${media.id}`,
              sizeBytes: 0,
              mimeType: media.mime_type ?? "application/octet-stream",
            },
          });
        }

        // 2. Store note: <text>
        const noteMatch = text.match(/^note:\s*(.+)$/i);
        if (noteMatch) {
          const target = await resolveEntityByPhone(from);
          await db.note.create({
            data: {
              entityType: target.entityType,
              entityId: target.entityId,
              content: `[WhatsApp ${from}] ${noteMatch[1].trim()}`,
            },
          });
        }

        // 3. On-demand report commands: report sales | report leads | report overdue
        const reportMatch = text.trim().match(/^report\s+(sales|leads|overdue)\b/i);
        if (reportMatch) {
          const kind = reportMatch[1].toLowerCase() as "sales" | "leads" | "overdue";
          const reportText = await buildWhatsAppReport(kind);
          await sendWhatsAppReply(from, reportText);
        }

        const { statusHint, logType } = parseQuickReplyStatus(text);
        const body = statusHint
          ? `${text}\n\n[Parsed quick-reply status: ${statusHint}]`
          : text;

        await db.whatsAppLog.create({
          data: {
            direction: "inbound",
            type: noteMatch ? "note" : reportMatch ? "report_request" : logType,
            recipient: from,
            body,
            status: "received",
            externalId: msg.id ?? null,
          },
        });
        processed += 1;
      }
    }
  }

  return NextResponse.json({ received: true, processed });
}
