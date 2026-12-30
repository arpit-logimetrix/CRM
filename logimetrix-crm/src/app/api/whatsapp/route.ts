import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getClientIp, logActivity, requireAuth } from "@/lib/auth";
import { formatCurrency, formatDate } from "@/lib/format";

const WA_SETTING_KEYS = [
  "wa_phone_number_id",
  "wa_business_account_id",
  "wa_access_token",
  "wa_verify_token",
  "wa_app_secret",
] as const;

const SENSITIVE_KEYS = new Set<string>([
  "wa_access_token",
  "wa_verify_token",
  "wa_app_secret",
]);

const MASK = "••••";

type WaSettingsMap = Record<(typeof WA_SETTING_KEYS)[number], string>;

async function loadWaSettings(): Promise<WaSettingsMap> {
  const rows = await db.setting.findMany({
    where: { key: { in: [...WA_SETTING_KEYS] } },
  });
  const map: WaSettingsMap = {
    wa_phone_number_id: "",
    wa_business_account_id: "",
    wa_access_token: "",
    wa_verify_token: "",
    wa_app_secret: "",
  };
  for (const row of rows) {
    if (row.key in map) {
      map[row.key as keyof WaSettingsMap] = row.value ?? "";
    }
  }
  return map;
}

function maskSettings(settings: WaSettingsMap) {
  const isConfigured = Boolean(
    settings.wa_phone_number_id.trim() && settings.wa_access_token.trim()
  );
  return {
    wa_phone_number_id: settings.wa_phone_number_id,
    wa_business_account_id: settings.wa_business_account_id,
    wa_access_token: settings.wa_access_token ? MASK : "",
    wa_verify_token: settings.wa_verify_token ? MASK : "",
    wa_app_secret: settings.wa_app_secret ? MASK : "",
    hasAccessToken: Boolean(settings.wa_access_token),
    hasVerifyToken: Boolean(settings.wa_verify_token),
    hasAppSecret: Boolean(settings.wa_app_secret),
    isConfigured,
  };
}

function getTodayBounds() {
  const now = new Date();
  const ymd = formatDate(now); // Asia/Kolkata YYYY-MM-DD
  const startOfToday = new Date(`${ymd}T00:00:00+05:30`);
  const endOfToday = new Date(`${ymd}T23:59:59.999+05:30`);
  return { now, ymd, startOfToday, endOfToday };
}

function normalizePhone(raw: string | null | undefined): string {
  return (raw || "").replace(/[^\d]/g, "");
}

function detectPriority(text: string): "Urgent" | "High" | "Medium" | "Low" {
  const lower = text.toLowerCase();
  if (/\b(urgent|asap|immediately|critical|emergency|blocker|p0|p1)\b/.test(lower)) {
    return "Urgent";
  }
  if (
    /\b(high priority|important|today|eod|deadline|broken|issue|error|bug|escalat|down)\b/.test(
      lower
    )
  ) {
    return "High";
  }
  if (/\b(low priority|whenever|later|no rush|fyi|minor|eventually)\b/.test(lower)) {
    return "Low";
  }
  return "Medium";
}

function extractTaskTitle(message: string): string {
  const firstLine = message
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (!firstLine) return "WhatsApp Follow-Up Task";
  const cleaned = firstLine.replace(/^(hi|hello|hey|please|pls|urgently?)[,:\s]+/i, "").trim();
  const candidate = cleaned || firstLine;
  const sentence = candidate.split(/[.!?]\s/)[0]?.trim() || candidate;
  return sentence.length > 96 ? `${sentence.slice(0, 93)}...` : sentence;
}

async function sendMetaWhatsAppMessage(params: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
}): Promise<{ ok: boolean; externalId?: string; errorMsg?: string }> {
  const to = normalizePhone(params.to);
  if (!to) {
    return { ok: false, errorMsg: "Recipient phone number is missing or invalid." };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(params.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body: params.body.slice(0, 4096) },
        }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        errorMsg: data?.error?.message || `Meta Cloud API responded with HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      externalId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      ok: false,
      errorMsg: err instanceof Error ? err.message : "Failed to reach Meta Cloud API.",
    };
  }
}

async function buildMorningDigest() {
  const { ymd, startOfToday, endOfToday } = getTodayBounds();
  const tasks = await db.task.findMany({
    where: {
      status: { not: "Complete" },
      dueDate: { not: null, lte: endOfToday },
    },
    include: {
      assignedTo: { select: { id: true, name: true, phone: true, email: true } },
      project: { select: { name: true } },
    },
    orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
  });

  const groups = new Map<
    string,
    {
      assigneeId: string | null;
      assigneeName: string;
      phone: string | null;
      overdueCount: number;
      dueTodayCount: number;
      tasks: {
        id: string;
        title: string;
        priority: string;
        status: string;
        dueDate: string | null;
        isOverdue: boolean;
        projectName: string | null;
      }[];
      message: string;
    }
  >();

  for (const t of tasks) {
    const key = t.assignedTo?.id ?? "unassigned";
    const isOverdue = Boolean(t.dueDate && t.dueDate < startOfToday);
    if (!groups.has(key)) {
      groups.set(key, {
        assigneeId: t.assignedTo?.id ?? null,
        assigneeName: t.assignedTo?.name ?? "Unassigned",
        phone: t.assignedTo?.phone ?? null,
        overdueCount: 0,
        dueTodayCount: 0,
        tasks: [],
        message: "",
      });
    }
    const g = groups.get(key)!;
    if (isOverdue) g.overdueCount += 1;
    else g.dueTodayCount += 1;
    g.tasks.push({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
      isOverdue,
      projectName: t.project?.name ?? null,
    });
  }

  const list = [...groups.values()].map((g) => {
    const lines = [
      `Good morning ${g.assigneeName}!`,
      `Your Logimetrix CRM Task Digest for ${ymd}:`,
      `Overdue: ${g.overdueCount} | Due Today: ${g.dueTodayCount}`,
      "",
      ...g.tasks.slice(0, 12).map((t, i) => {
        const tag = t.isOverdue ? "OVERDUE" : "TODAY";
        const proj = t.projectName ? ` (${t.projectName})` : "";
        return `${i + 1}. [${tag}] ${t.title}${proj} — ${t.priority}`;
      }),
    ];
    if (g.tasks.length > 12) {
      lines.push(`...and ${g.tasks.length - 12} more task(s) in CRM.`);
    }
    lines.push("", "Reply DONE, IN PROGRESS, or HELP for quick status updates.");
    return { ...g, message: lines.join("\n") };
  });

  return {
    date: ymd,
    totalTasks: tasks.length,
    overdueTotal: list.reduce((s, g) => s + g.overdueCount, 0),
    dueTodayTotal: list.reduce((s, g) => s + g.dueTodayCount, 0),
    groups: list,
  };
}

async function buildEodSummary() {
  const { now, ymd, startOfToday, endOfToday } = getTodayBounds();

  const [completedToday, pendingTasks, overdueTasks, timesheets] = await Promise.all([
    db.task.findMany({
      where: {
        status: "Complete",
        updatedAt: { gte: startOfToday, lte: endOfToday },
      },
      include: {
        assignedTo: { select: { name: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    db.task.count({
      where: { status: { not: "Complete" } },
    }),
    db.task.count({
      where: {
        status: { not: "Complete" },
        dueDate: { lt: startOfToday },
      },
    }),
    db.timesheet.findMany({
      where: {
        startTime: { gte: startOfToday, lte: endOfToday },
      },
      include: {
        user: { select: { name: true } },
      },
    }),
  ]);

  let totalMinutes = 0;
  const hoursByUser = new Map<string, number>();
  for (const ts of timesheets) {
    const end = ts.endTime ?? now;
    const mins = Math.max(0, (end.getTime() - ts.startTime.getTime()) / 60000);
    totalMinutes += mins;
    const name = ts.user?.name ?? "Staff";
    hoursByUser.set(name, (hoursByUser.get(name) ?? 0) + mins);
  }
  const totalHours = Number((totalMinutes / 60).toFixed(2));
  const staffHours = [...hoursByUser.entries()]
    .map(([name, mins]) => ({ name, hours: Number((mins / 60).toFixed(2)) }))
    .sort((a, b) => b.hours - a.hours);

  const lines = [
    `Logimetrix CRM — EOD Manager Summary (${ymd})`,
    `Completed Today: ${completedToday.length}`,
    `Pending Open Tasks: ${pendingTasks}`,
    `Overdue Tasks: ${overdueTasks}`,
    `Hours Logged Today: ${totalHours}h`,
  ];

  if (completedToday.length > 0) {
    lines.push("", "Completed highlights:");
    for (const t of completedToday.slice(0, 8)) {
      lines.push(`• ${t.title} (${t.assignedTo?.name ?? "Unassigned"})`);
    }
  }
  if (staffHours.length > 0) {
    lines.push("", "Time logged by staff:");
    for (const sh of staffHours.slice(0, 8)) {
      lines.push(`• ${sh.name}: ${sh.hours}h`);
    }
  }

  return {
    date: ymd,
    completedTodayCount: completedToday.length,
    completedToday: completedToday.slice(0, 10).map((t) => ({
      id: t.id,
      title: t.title,
      assigneeName: t.assignedTo?.name ?? "Unassigned",
    })),
    pendingCount: pendingTasks,
    overdueCount: overdueTasks,
    totalHoursToday: totalHours,
    staffHours,
    message: lines.join("\n"),
  };
}

function buildClientUpdateMessage(
  entityType: "invoice" | "proposal" | "ticket",
  entity: Record<string, unknown>
): string {
  if (entityType === "invoice") {
    const number = String(entity.number ?? "");
    const status = String(entity.status ?? "");
    const currency = String(entity.currency ?? "INR");
    const total = Number(entity.total ?? 0);
    const paid = Number(entity.amountPaid ?? 0);
    const balance = Math.max(0, total - paid);
    const due = entity.dueDate ? formatDate(String(entity.dueDate)) : "—";
    const customer = (entity.customer as { company?: string } | null)?.company ?? "Valued Client";
    return [
      `Hello ${customer},`,
      `Here is your Logimetrix invoice update for ${number}:`,
      `Status: ${status}`,
      `Total Amount: ${formatCurrency(total, currency)}`,
      balance > 0 ? `Balance Due: ${formatCurrency(balance, currency)}` : `Payment Status: Fully Paid`,
      `Due Date: ${due}`,
      "",
      "Please reply here if you need any assistance.",
    ].join("\n");
  }
  if (entityType === "proposal") {
    const number = String(entity.number ?? "");
    const subject = String(entity.subject ?? "");
    const status = String(entity.status ?? "");
    const currency = String(entity.currency ?? "INR");
    const total = Number(entity.total ?? 0);
    const validUntil = entity.validUntil ? formatDate(String(entity.validUntil)) : "—";
    const customer =
      (entity.customer as { company?: string } | null)?.company ??
      String(entity.toName ?? "Valued Client");
    return [
      `Hello ${customer},`,
      `Update on proposal ${number}: ${subject}`,
      `Status: ${status}`,
      `Proposal Value: ${formatCurrency(total, currency)}`,
      `Valid Until: ${validUntil}`,
      "",
      "Reply to confirm or request revisions anytime.",
    ].join("\n");
  }
  const number = String(entity.number ?? "");
  const subject = String(entity.subject ?? "");
  const statusName = (entity.status as { name?: string } | null)?.name ?? "Open";
  const priorityName = (entity.priority as { name?: string } | null)?.name ?? "Normal";
  const customer =
    (entity.customer as { company?: string } | null)?.company ??
    String(entity.requester ?? "Valued Client");
  return [
    `Hello ${customer},`,
    `Support ticket update for ${number}: ${subject}`,
    `Current Status: ${statusName}`,
    `Priority: ${priorityName}`,
    "",
    "Our support team is actively monitoring this ticket. Reply here with any updates.",
  ].join("\n");
}

export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  const [
    settings,
    logs,
    morningDigest,
    eodSummary,
    staff,
    invoices,
    proposals,
    tickets,
    tasks,
  ] = await Promise.all([
    loadWaSettings(),
    db.whatsAppLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    buildMorningDigest(),
    buildEodSummary(),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, phone: true, isAdmin: true, jobTitle: true },
      orderBy: { name: "asc" },
    }),
    db.invoice.findMany({
      include: { customer: { select: { company: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.proposal.findMany({
      include: { customer: { select: { company: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.ticket.findMany({
      include: {
        customer: { select: { company: true, phone: true } },
        status: { select: { name: true } },
        priority: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.task.findMany({
      where: { status: { not: "Complete" } },
      select: { id: true, title: true, status: true, priority: true, dueDate: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
  ]);

  return NextResponse.json({
    config: maskSettings(settings),
    logs,
    morningDigest,
    eodSummary,
    staff,
    invoices: invoices.map((inv) => ({
      id: inv.id,
      number: inv.number,
      status: inv.status,
      currency: inv.currency,
      total: inv.total,
      amountPaid: inv.amountPaid,
      dueDate: inv.dueDate,
      customerName: inv.customer?.company ?? null,
      phone: inv.customer?.phone ?? null,
      preview: buildClientUpdateMessage("invoice", inv as unknown as Record<string, unknown>),
    })),
    proposals: proposals.map((prop) => ({
      id: prop.id,
      number: prop.number,
      subject: prop.subject,
      status: prop.status,
      currency: prop.currency,
      total: prop.total,
      validUntil: prop.validUntil,
      customerName: prop.customer?.company ?? prop.toName ?? null,
      phone: prop.customer?.phone ?? null,
      preview: buildClientUpdateMessage("proposal", prop as unknown as Record<string, unknown>),
    })),
    tickets: tickets.map((tkt) => ({
      id: tkt.id,
      number: tkt.number,
      subject: tkt.subject,
      status: tkt.status?.name ?? "Open",
      priority: tkt.priority?.name ?? "Medium",
      customerName: tkt.customer?.company ?? tkt.requester ?? null,
      phone: tkt.customer?.phone ?? null,
      preview: buildClientUpdateMessage("ticket", tkt as unknown as Record<string, unknown>),
    })),
    tasks,
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const settings = await loadWaSettings();
  const isConfigured = Boolean(
    settings.wa_phone_number_id.trim() && settings.wa_access_token.trim()
  );

  // ── Save Meta Cloud API Configuration (Admin only) ──────────────────────
  if (action === "save_config") {
    if (!user.isAdmin) {
      return NextResponse.json(
        { error: "Only administrators can update WhatsApp API configuration." },
        { status: 403 }
      );
    }

    const updatedKeys: string[] = [];
    for (const key of WA_SETTING_KEYS) {
      if (!(key in body)) continue;
      const raw = body[key];
      const val = typeof raw === "string" ? raw.trim() : "";

      if (val === "__CLEAR__") {
        await db.setting.upsert({
          where: { key },
          create: { key, value: "", group: "whatsapp" },
          update: { value: "", group: "whatsapp" },
        });
        updatedKeys.push(key);
        continue;
      }

      if (SENSITIVE_KEYS.has(key) && (!val || val === MASK || val.startsWith(MASK))) {
        // Never overwrite an existing token with the masked placeholder
        continue;
      }

      await db.setting.upsert({
        where: { key },
        create: { key, value: val, group: "whatsapp" },
        update: { value: val, group: "whatsapp" },
      });
      updatedKeys.push(key);
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "update",
      module: "whatsapp",
      description: `Updated WhatsApp Business Cloud API configuration (${updatedKeys.join(", ") || "no changes"}).`,
      ipAddress: ip,
    });

    const refreshed = await loadWaSettings();
    return NextResponse.json({
      ok: true,
      config: maskSettings(refreshed),
      message: "WhatsApp configuration saved.",
    });
  }

  // ── Send Morning Task Digest ────────────────────────────────────────────
  if (action === "send_morning_digest") {
    const assigneeId = typeof body.assigneeId === "string" ? body.assigneeId : null;
    const digest = await buildMorningDigest();
    const targets = assigneeId
      ? digest.groups.filter((g) => g.assigneeId === assigneeId)
      : digest.groups;

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "No due-today or overdue tasks found to include in a digest." },
        { status: 400 }
      );
    }

    const createdLogs = [];
    let sentCount = 0;
    let unconfiguredCount = 0;
    let failedCount = 0;

    for (const target of targets) {
      const recipientLabel = target.phone
        ? `${target.assigneeName} (${target.phone})`
        : target.assigneeName;

      if (!isConfigured) {
        const log = await db.whatsAppLog.create({
          data: {
            direction: "outbound",
            type: "morning_digest",
            recipient: recipientLabel,
            body: target.message,
            status: "unconfigured",
            errorMsg:
              "Meta Cloud API credentials are not configured. Add Phone Number ID and Access Token in the Configuration tab.",
          },
        });
        createdLogs.push(log);
        unconfiguredCount += 1;
        continue;
      }

      if (!target.phone) {
        const log = await db.whatsAppLog.create({
          data: {
            direction: "outbound",
            type: "morning_digest",
            recipient: recipientLabel,
            body: target.message,
            status: "failed",
            errorMsg: "No phone number configured on staff profile.",
          },
        });
        createdLogs.push(log);
        failedCount += 1;
        continue;
      }

      const result = await sendMetaWhatsAppMessage({
        phoneNumberId: settings.wa_phone_number_id,
        accessToken: settings.wa_access_token,
        to: target.phone,
        body: target.message,
      });

      const log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "morning_digest",
          recipient: recipientLabel,
          body: target.message,
          status: result.ok ? "sent" : "failed",
          externalId: result.externalId ?? null,
          errorMsg: result.errorMsg ?? null,
        },
      });
      createdLogs.push(log);
      if (result.ok) sentCount += 1;
      else failedCount += 1;
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "whatsapp",
      description: `Morning task digest processed (${sentCount} sent, ${unconfiguredCount} unconfigured, ${failedCount} failed).`,
      ipAddress: ip,
    });

    const message = !isConfigured
      ? "Meta Cloud API credentials are not configured. Logged digest(s) as unconfigured — add credentials in the Configuration tab."
      : `Morning digest processed: ${sentCount} sent, ${failedCount} failed.`;

    return NextResponse.json({
      ok: true,
      isConfigured,
      sentCount,
      unconfiguredCount,
      failedCount,
      logs: createdLogs,
      message,
    });
  }

  // ── Send EOD Manager Summary ────────────────────────────────────────────
  if (action === "send_eod_summary") {
    const summary = await buildEodSummary();
    let recipientPhone = typeof body.recipient === "string" ? body.recipient.trim() : "";
    let recipientLabel = recipientPhone || "Management";

    if (!recipientPhone) {
      const admin = await db.user.findFirst({
        where: { isAdmin: true, active: true, phone: { not: null } },
        select: { name: true, phone: true },
      });
      if (admin?.phone) {
        recipientPhone = admin.phone;
        recipientLabel = `${admin.name} (${admin.phone})`;
      }
    }

    let log;
    if (!isConfigured) {
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "eod_summary",
          recipient: recipientLabel,
          body: summary.message,
          status: "unconfigured",
          errorMsg:
            "Meta Cloud API credentials are not configured. Add Phone Number ID and Access Token in the Configuration tab.",
        },
      });
    } else if (!recipientPhone) {
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "eod_summary",
          recipient: recipientLabel,
          body: summary.message,
          status: "failed",
          errorMsg: "No recipient phone number provided and no admin phone found.",
        },
      });
    } else {
      const result = await sendMetaWhatsAppMessage({
        phoneNumberId: settings.wa_phone_number_id,
        accessToken: settings.wa_access_token,
        to: recipientPhone,
        body: summary.message,
      });
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "eod_summary",
          recipient: recipientLabel,
          body: summary.message,
          status: result.ok ? "sent" : "failed",
          externalId: result.externalId ?? null,
          errorMsg: result.errorMsg ?? null,
        },
      });
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "whatsapp",
      description: `EOD manager summary logged with status: ${log.status}.`,
      ipAddress: ip,
    });

    const message =
      log.status === "unconfigured"
        ? "Meta Cloud API credentials are not configured. EOD summary logged as unconfigured — add credentials in the Configuration tab."
        : log.status === "sent"
          ? "EOD manager summary sent via WhatsApp Cloud API."
          : log.errorMsg || "Failed to send EOD summary.";

    return NextResponse.json({ ok: true, isConfigured, log, message });
  }

  // ── Message / Voice Transcript → Real CRM Task ──────────────────────────
  if (action === "message_to_task") {
    const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
    if (!rawMessage) {
      return NextResponse.json(
        { error: "Please paste a client WhatsApp message or voice-note transcript." },
        { status: 400 }
      );
    }

    const sender = typeof body.sender === "string" ? body.sender.trim() : "";
    const explicitTitle = typeof body.title === "string" ? body.title.trim() : "";
    const assignedToId =
      typeof body.assignedToId === "string" && body.assignedToId ? body.assignedToId : null;
    const dueDateRaw =
      typeof body.dueDate === "string" && body.dueDate ? new Date(body.dueDate) : null;
    const dueDate = dueDateRaw && !Number.isNaN(dueDateRaw.getTime()) ? dueDateRaw : null;

    const detectedPriority = detectPriority(rawMessage);
    const title = explicitTitle || extractTaskTitle(rawMessage);

    const descriptionParts = [
      sender ? `Source: WhatsApp message from ${sender}` : "Source: WhatsApp message",
      `Auto-detected priority: ${detectedPriority}`,
      "",
      rawMessage,
    ];

    const task = await db.task.create({
      data: {
        title,
        description: descriptionParts.join("\n"),
        status: "Not Started",
        priority: detectedPriority,
        assignedToId,
        dueDate,
        tags: "whatsapp",
      },
      include: {
        assignedTo: { select: { id: true, name: true } },
      },
    });

    const log = await db.whatsAppLog.create({
      data: {
        direction: "inbound",
        type: "message_to_task",
        recipient: sender || "Client",
        body: `${rawMessage}\n\n→ Created Task: ${task.title} [${task.priority}]`,
        status: "received",
      },
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "whatsapp",
      entityId: task.id,
      description: `Created CRM task "${task.title}" (${task.priority}) from WhatsApp message.`,
      ipAddress: ip,
    });

    return NextResponse.json({
      ok: true,
      task,
      log,
      detectedPriority,
      message: `Created task "${task.title}" with ${detectedPriority} priority.`,
    });
  }

  // ── Client Status Update (Invoice / Proposal / Ticket) ──────────────────
  if (action === "client_update") {
    const entityType = String(body.entityType ?? "");
    const entityId = String(body.entityId ?? "");
    const customMessage =
      typeof body.customMessage === "string" ? body.customMessage.trim() : "";
    let recipientPhone = typeof body.recipient === "string" ? body.recipient.trim() : "";

    if (!["invoice", "proposal", "ticket"].includes(entityType) || !entityId) {
      return NextResponse.json(
        { error: "Please select a valid invoice, proposal, or ticket." },
        { status: 400 }
      );
    }

    let entity: Record<string, unknown> | null = null;
    let entityLabel = entityId;
    if (entityType === "invoice") {
      const inv = await db.invoice.findUnique({
        where: { id: entityId },
        include: { customer: { select: { company: true, phone: true } } },
      });
      if (inv) {
        entity = inv as unknown as Record<string, unknown>;
        entityLabel = inv.number;
        if (!recipientPhone && inv.customer?.phone) recipientPhone = inv.customer.phone;
      }
    } else if (entityType === "proposal") {
      const prop = await db.proposal.findUnique({
        where: { id: entityId },
        include: { customer: { select: { company: true, phone: true } } },
      });
      if (prop) {
        entity = prop as unknown as Record<string, unknown>;
        entityLabel = prop.number;
        if (!recipientPhone && prop.customer?.phone) recipientPhone = prop.customer.phone;
      }
    } else if (entityType === "ticket") {
      const tkt = await db.ticket.findUnique({
        where: { id: entityId },
        include: {
          customer: { select: { company: true, phone: true } },
          status: { select: { name: true } },
          priority: { select: { name: true } },
        },
      });
      if (tkt) {
        entity = tkt as unknown as Record<string, unknown>;
        entityLabel = tkt.number;
        if (!recipientPhone && tkt.customer?.phone) recipientPhone = tkt.customer.phone;
      }
    }

    if (!entity) {
      return NextResponse.json({ error: `Selected ${entityType} was not found.` }, { status: 404 });
    }

    const text =
      customMessage ||
      buildClientUpdateMessage(entityType as "invoice" | "proposal" | "ticket", entity);

    const recipientLabel = recipientPhone || "Client (no phone)";

    let log;
    if (!isConfigured) {
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "client_update",
          recipient: recipientLabel,
          body: text,
          status: "unconfigured",
          errorMsg:
            "Meta Cloud API credentials are not configured. Add Phone Number ID and Access Token in the Configuration tab.",
        },
      });
    } else if (!recipientPhone) {
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "client_update",
          recipient: recipientLabel,
          body: text,
          status: "failed",
          errorMsg: "Recipient phone number is required to send via WhatsApp Cloud API.",
        },
      });
    } else {
      const result = await sendMetaWhatsAppMessage({
        phoneNumberId: settings.wa_phone_number_id,
        accessToken: settings.wa_access_token,
        to: recipientPhone,
        body: text,
      });
      log = await db.whatsAppLog.create({
        data: {
          direction: "outbound",
          type: "client_update",
          recipient: recipientLabel,
          body: text,
          status: result.ok ? "sent" : "failed",
          externalId: result.externalId ?? null,
          errorMsg: result.errorMsg ?? null,
        },
      });
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "whatsapp",
      entityId,
      description: `Client WhatsApp update for ${entityType} ${entityLabel} logged with status: ${log.status}.`,
      ipAddress: ip,
    });

    const message =
      log.status === "unconfigured"
        ? "Meta Cloud API credentials are not configured. Client update logged as unconfigured — add credentials in the Configuration tab."
        : log.status === "sent"
          ? `WhatsApp update sent for ${entityType} ${entityLabel}.`
          : log.errorMsg || "Failed to send client WhatsApp update.";

    return NextResponse.json({ ok: true, isConfigured, log, message });
  }

  return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
}
