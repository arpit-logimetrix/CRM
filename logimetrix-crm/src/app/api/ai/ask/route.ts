import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  AI_UNCONFIGURED_NOTE,
  callAi,
  getAiConfig,
  logAiPrompt,
  safeParseJson,
} from "@/lib/ai";
import { preparePendingAction, type RawAiProposal } from "@/lib/ai-actions";
import { checkAiRateLimit } from "@/lib/rate-limit";

const MAX_PROMPT_CHARS = 2000;
const WHITE_LABEL_MODEL = "Logimetrix Flow";
const WHITE_LABEL_PROVIDER = "logimetrix";

function sanitizePrompt(raw: string): string {
  // Strip ASCII control characters except newline/tab
  return raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
}

interface LiveCrmContext {
  leads: {
    total: number;
    active: number;
    converted: number;
    pipelineValue: number;
  };
  customers: {
    active: number;
  };
  invoices: {
    total: number;
    overdueCount: number;
    unpaidCount: number;
    unpaidBalance: number;
    collectedRevenue: number;
  };
  tickets: {
    total: number;
    openCount: number;
  };
  projects: {
    total: number;
    activeCount: number;
  };
  tasks: {
    openCount: number;
    dueOrOverdueCount: number;
  };
  contracts: {
    activeCount: number;
  };
}

async function computeLiveContext(userId: string) {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const [
    totalLeads,
    activeLeads,
    convertedLeads,
    leadValueAgg,
    activeCustomers,
    allInvoices,
    totalTickets,
    openTickets,
    totalProjects,
    activeProjects,
    openTasks,
    dueTasks,
    activeContracts,
    recentLeads,
    recentTasks,
    recentTickets,
    recentCustomers,
    myTodos,
    leadStatuses,
    leadSources,
    ticketStatuses,
    ticketPriorities,
    ticketDepartments,
    staffUsers,
  ] = await Promise.all([
    db.lead.count(),
    db.lead.count({ where: { isLost: false, isJunk: false, convertedAt: null } }),
    db.lead.count({ where: { convertedAt: { not: null } } }),
    db.lead.aggregate({
      where: { isLost: false, isJunk: false, convertedAt: null },
      _sum: { value: true },
    }),
    db.customer.count({ where: { active: true } }),
    db.invoice.findMany({
      select: { status: true, total: true, amountPaid: true, dueDate: true },
    }),
    db.ticket.count(),
    db.ticket.count({
      where: {
        OR: [
          { statusId: null },
          { status: { name: { notIn: ["Closed", "Resolved"] } } },
        ],
      },
    }),
    db.project.count(),
    db.project.count({ where: { status: "In Progress" } }),
    db.task.count({ where: { status: { not: "Complete" } } }),
    db.task.count({
      where: {
        status: { not: "Complete" },
        dueDate: { lte: endOfToday },
      },
    }),
    db.contract.count({ where: { status: { in: ["Active", "Signed"] } } }),
    db.lead.findMany({
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: {
        id: true,
        name: true,
        company: true,
        email: true,
        phone: true,
        value: true,
        isLost: true,
        isJunk: true,
        status: { select: { name: true } },
        assignedTo: { select: { name: true } },
      },
    }),
    db.task.findMany({
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        assignedTo: { select: { name: true } },
      },
    }),
    db.ticket.findMany({
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: {
        id: true,
        number: true,
        subject: true,
        status: { select: { name: true } },
        priority: { select: { name: true } },
        department: { select: { name: true } },
        assignedTo: { select: { name: true } },
      },
    }),
    db.customer.findMany({
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: { id: true, company: true, phone: true, website: true, tags: true, active: true },
    }),
    db.todoItem.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, description: true, finished: true },
    }),
    db.leadStatus.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.leadSource.findMany({ select: { id: true, name: true } }),
    db.ticketStatus.findMany({ select: { id: true, name: true } }),
    db.ticketPriority.findMany({ select: { id: true, name: true } }),
    db.ticketDepartment.findMany({ select: { id: true, name: true } }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true },
      take: 30,
    }),
  ]);

  let overdueCount = 0;
  let unpaidCount = 0;
  let unpaidBalance = 0;
  let collectedRevenue = 0;

  for (const inv of allInvoices) {
    collectedRevenue += inv.amountPaid || 0;
    const balance = Math.max(0, (inv.total || 0) - (inv.amountPaid || 0));
    const isPaidOrDraft = inv.status === "Paid" || inv.status === "Draft";
    if (!isPaidOrDraft && balance > 0) {
      unpaidCount += 1;
      unpaidBalance += balance;
    }
    if (
      inv.status === "Overdue" ||
      (!isPaidOrDraft && balance > 0 && inv.dueDate && inv.dueDate < now)
    ) {
      overdueCount += 1;
    }
  }

  const metrics: LiveCrmContext = {
    leads: {
      total: totalLeads,
      active: activeLeads,
      converted: convertedLeads,
      pipelineValue: Math.round((leadValueAgg._sum.value ?? 0) * 100) / 100,
    },
    customers: { active: activeCustomers },
    invoices: {
      total: allInvoices.length,
      overdueCount,
      unpaidCount,
      unpaidBalance: Math.round(unpaidBalance * 100) / 100,
      collectedRevenue: Math.round(collectedRevenue * 100) / 100,
    },
    tickets: { total: totalTickets, openCount: openTickets },
    projects: { total: totalProjects, activeCount: activeProjects },
    tasks: { openCount: openTasks, dueOrOverdueCount: dueTasks },
    contracts: { activeCount: activeContracts },
  };

  const lookups = {
    todayIso: now.toISOString().slice(0, 10),
    leadStatuses,
    leadSources,
    ticketStatuses,
    ticketPriorities,
    ticketDepartments,
    staffUsers,
    leads: recentLeads.map((l) => ({
      id: l.id,
      name: l.name,
      company: l.company,
      value: l.value,
      status: l.status?.name ?? null,
      assignedTo: l.assignedTo?.name ?? null,
      isLost: l.isLost,
    })),
    tasks: recentTasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
      assignedTo: t.assignedTo?.name ?? null,
    })),
    tickets: recentTickets.map((t) => ({
      id: t.id,
      number: t.number,
      subject: t.subject,
      status: t.status?.name ?? null,
      priority: t.priority?.name ?? null,
      department: t.department?.name ?? null,
      assignedTo: t.assignedTo?.name ?? null,
    })),
    customers: recentCustomers,
    myTodos,
  };

  return { metrics, lookups };
}

function formatLiveSummary(ctx: LiveCrmContext): string {
  const fmtMoney = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  return [
    "Here is your live CRM snapshot from the database:",
    `• Leads: ${ctx.leads.total} total (${ctx.leads.active} active, ${ctx.leads.converted} converted) — active pipeline value ${fmtMoney(ctx.leads.pipelineValue)}.`,
    `• Customers: ${ctx.customers.active} active.`,
    `• Invoices: ${ctx.invoices.total} total — ${ctx.invoices.unpaidCount} unpaid (${fmtMoney(ctx.invoices.unpaidBalance)} balance), ${ctx.invoices.overdueCount} overdue, ${fmtMoney(ctx.invoices.collectedRevenue)} collected.`,
    `• Support Tickets: ${ctx.tickets.openCount} open out of ${ctx.tickets.total} total.`,
    `• Projects: ${ctx.projects.activeCount} in progress out of ${ctx.projects.total} total.`,
    `• Tasks: ${ctx.tasks.openCount} open (${ctx.tasks.dueOrOverdueCount} due today or overdue).`,
    `• Active/Signed Contracts: ${ctx.contracts.activeCount}.`,
  ].join("\n");
}

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const rate = checkAiRateLimit(auth.user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: rate.reason || "Too many requests. Please slow down." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  let body: { prompt?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? sanitizePrompt(body.prompt) : "";
  if (!prompt) {
    return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return NextResponse.json(
      { error: `Prompt is too long (max ${MAX_PROMPT_CHARS} characters).` },
      { status: 400 }
    );
  }

  const historyArr = Array.isArray(body.history)
    ? body.history
        .filter(
          (m): m is { role: "user" | "assistant"; text: string } =>
            Boolean(m) &&
            typeof m === "object" &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.text === "string" &&
            m.text.trim().length > 0
        )
        .slice(-6)
    : [];

  const { metrics, lookups } = await computeLiveContext(auth.user.id);
  const config = await getAiConfig();

  if (!config.isConfigured) {
    const summary = formatLiveSummary(metrics);
    const answer = `${summary}\n\nNote: ${AI_UNCONFIGURED_NOTE}`;
    await logAiPrompt({
      userId: auth.user.id,
      feature: "ask_crm",
      provider: config.provider,
      model: config.model,
      prompt,
      response: answer,
      status: "unconfigured",
      durationMs: 0,
      redactKey: config.apiKey,
    });
    return NextResponse.json({
      status: "unconfigured",
      answer,
      proposedAction: null,
      context: metrics,
      provider: WHITE_LABEL_PROVIDER,
      model: WHITE_LABEL_MODEL,
      durationMs: 0,
      note: "Assistant is not configured yet. Please contact your administrator.",
    });
  }

  const system = [
    "You are Flow AI, an accurate CRM assistant for Logimetrix CRM with READ + APPROVAL-GATED EDIT capability.",
    `Current signed-in user: ${auth.user.name} (id: ${auth.user.id}, email: ${auth.user.email}).`,
    "You NEVER execute changes yourself. When the user asks to create, update, reply to, or complete a supported CRM record, return a `proposedAction` so the user can review the exact diff and click Approve.",
    "Always return STRICT JSON with this shape:",
    '{"answer": string, "proposedAction": null | {"type": string, "entityType": string, "entityId": string | null, "summary": string, "changes": object}}',
    "Allowed `proposedAction.type` values and `changes` fields:",
    '- "lead.create": {name, title?, company?, email?, phone?, website?, value?, description?, tags?, statusId?, sourceId?, assignedToId?}',
    '- "lead.update" (requires entityId): {statusId?, assignedToId?, value?, phone?, email?, company?, description?, tags?, isLost?, isJunk?}',
    '- "task.create": {title, description?, status?: "Not Started"|"In Progress"|"Testing"|"Awaiting Feedback"|"Complete", priority?: "Low"|"Medium"|"High"|"Urgent", dueDate?: "YYYY-MM-DD", assignedToId?, relationType?, relationId?, tags?}',
    '- "task.update" (requires entityId): {title?, description?, status?, priority?, dueDate?: "YYYY-MM-DD", assignedToId?, tags?}',
    '- "ticket.update" (requires entityId): {statusId?, priorityId?, departmentId?, assignedToId?}',
    '- "ticket.reply" (requires entityId): {message}',
    '- "customer.update" (requires entityId): {phone?, website?, tags?, active?}',
    '- "note.create": {entityType: "lead"|"customer"|"task"|"ticket"|"project"|"contract"|"invoice", entityId, content}',
    '- "todo.create": {description}',
    '- "todo.complete" (requires entityId): {finished: boolean}',
    '- "reminder.create": {entityType, entityId, description, remindAt: ISO datetime}',
    "RULES:",
    "1. NEVER invent IDs. Pick exact IDs from LIVE_CRM_LOOKUPS_JSON. If you cannot find the record or the user's request is ambiguous, set proposedAction to null and ask a short clarifying question.",
    "2. Do NOT propose deletes, invoice/payment/contract edits, or user/role edits. Politely explain those require manual action.",
    "3. Format `answer` cleanly using concise markdown (short bullets, **bold** key numbers/names). Always use INR (₹) for currency values.",
    "4. If proposing an action, keep `answer` brief and say the user can review and click **Approve & Apply** below.",
    `LIVE_CRM_METRICS_JSON=${JSON.stringify(metrics)}`,
    `LIVE_CRM_LOOKUPS_JSON=${JSON.stringify(lookups)}`,
  ].join("\n");

  const conversationPrefix =
    historyArr.length > 0
      ? `Recent conversation:\n${historyArr.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text.slice(0, 400)}`).join("\n")}\n\n`
      : "";

  const result = await callAi({
    system,
    prompt: `${conversationPrefix}User request: ${prompt}`,
    maxTokens: 900,
    temperature: 0.15,
    jsonMode: true,
  });

  if (result.status !== "success") {
    const fallback = `${formatLiveSummary(metrics)}\n\nNote: Logimetrix Flow is temporarily unavailable, so this live database snapshot is shown instead.`;
    await logAiPrompt({
      userId: auth.user.id,
      feature: "ask_crm",
      provider: result.provider,
      model: result.model,
      prompt,
      response: result.error || fallback,
      status: result.status,
      durationMs: result.durationMs,
      redactKey: config.apiKey,
    });
    return NextResponse.json({
      status: result.status,
      answer: fallback,
      proposedAction: null,
      context: metrics,
      provider: WHITE_LABEL_PROVIDER,
      model: WHITE_LABEL_MODEL,
      durationMs: result.durationMs,
    });
  }

  const parsed = safeParseJson<{
    answer?: string;
    proposedAction?: RawAiProposal | null;
  }>(result.content);

  let answer =
    typeof parsed?.answer === "string" && parsed.answer.trim()
      ? parsed.answer.trim()
      : result.content.trim();

  let proposedAction = null;
  if (parsed?.proposedAction && typeof parsed.proposedAction === "object" && parsed.proposedAction.type) {
    const prepared = await preparePendingAction(auth.user, parsed.proposedAction);
    if (prepared.action) {
      proposedAction = prepared.action;
    } else if (prepared.error) {
      answer = `${answer}\n\n⚠️ *Could not prepare the edit request:* ${prepared.error}`;
    }
  }

  await logAiPrompt({
    userId: auth.user.id,
    feature: proposedAction ? "ask_crm_action_proposal" : "ask_crm",
    provider: result.provider,
    model: result.model,
    prompt,
    response: proposedAction ? `${answer} [PROPOSED: ${proposedAction.actionType}]` : answer,
    status: "success",
    durationMs: result.durationMs,
    redactKey: config.apiKey,
  });

  return NextResponse.json({
    status: "success",
    answer,
    proposedAction,
    context: metrics,
    provider: WHITE_LABEL_PROVIDER,
    model: WHITE_LABEL_MODEL,
    durationMs: result.durationMs,
  });
}
