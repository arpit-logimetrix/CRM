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

// ─── GET: Recent AiPromptLog entries (auth/admin gated) ─────────────────────

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const rawLimit = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 100) : 50;
  const feature = url.searchParams.get("feature")?.trim() || undefined;

  const where: Record<string, unknown> = {};
  if (!auth.user.isAdmin) {
    where.userId = auth.user.id;
  }
  if (feature) {
    where.feature = feature;
  }

  const logs = await db.aiPromptLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      userId: true,
      feature: true,
      provider: true,
      model: true,
      prompt: true,
      response: true,
      status: true,
      durationMs: true,
      createdAt: true,
      user: {
        select: { name: true, email: true },
      },
    },
  });

  return NextResponse.json({ logs });
}

// ─── Deterministic Helpers (clearly labelled when AI is unconfigured) ───────

function scoreLeadDeterministic(lead: {
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  value: number;
  description: string | null;
  isLost: boolean;
  isJunk: boolean;
  gdprConsent: boolean;
  status: { name: string } | null;
  source: { name: string } | null;
  convertedAt: Date | null;
}): { score: number; summary: string; reasons: string[] } {
  const reasons: string[] = [];
  if (lead.convertedAt) {
    return {
      score: 100,
      summary: "[Rule-based] Already converted to a customer.",
      reasons: ["Lead is already converted"],
    };
  }
  if (lead.isJunk) {
    return {
      score: 5,
      summary: "[Rule-based] Marked as junk lead.",
      reasons: ["Marked as junk"],
    };
  }
  if (lead.isLost) {
    return {
      score: 10,
      summary: "[Rule-based] Marked as lost lead.",
      reasons: ["Marked as lost"],
    };
  }

  let score = 20;
  if (lead.email) {
    score += 12;
    reasons.push("Email provided (+12)");
  }
  if (lead.phone) {
    score += 10;
    reasons.push("Phone provided (+10)");
  }
  if (lead.company) {
    score += 10;
    reasons.push("Company specified (+10)");
  }
  if (lead.website) {
    score += 5;
    reasons.push("Website specified (+5)");
  }
  if (lead.description && lead.description.trim().length > 20) {
    score += 8;
    reasons.push("Detailed requirements (+8)");
  }
  if (lead.gdprConsent) {
    score += 5;
    reasons.push("GDPR consent recorded (+5)");
  }

  if (lead.value >= 100000) {
    score += 25;
    reasons.push("High deal value >= 100k (+25)");
  } else if (lead.value >= 25000) {
    score += 15;
    reasons.push("Moderate deal value >= 25k (+15)");
  } else if (lead.value > 0) {
    score += 8;
    reasons.push("Positive deal value (+8)");
  }

  const statusName = (lead.status?.name || "").toLowerCase();
  if (statusName.includes("qualified") || statusName.includes("proposal") || statusName.includes("negotiation")) {
    score += 10;
    reasons.push(`Advanced status: ${lead.status?.name} (+10)`);
  }

  score = Math.min(100, Math.max(0, score));
  const tier = score >= 75 ? "Hot" : score >= 50 ? "Warm" : "Cold";
  const summary = `[Rule-based] ${tier} lead (${score}/100). Signals: ${reasons.join("; ") || "basic profile only"}.`;
  return { score, summary, reasons };
}

function parseNotesDeterministic(
  notes: string
): Array<{ title: string; priority: "Low" | "Medium" | "High" | "Urgent"; dueDays: number }> {
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tasks: Array<{ title: string; priority: "Low" | "Medium" | "High" | "Urgent"; dueDays: number }> = [];
  for (const line of lines) {
    const cleaned = line.replace(/^[-*•\d.)\[\]xX\s]+/, "").trim();
    if (cleaned.length < 4) continue;
    const isBullet = /^[-*•]|^\d+[.)]|^\[[ xX]?\]/.test(line);
    const hasActionCue = /\b(todo|action|follow\s*up|send|prepare|schedule|call|review|fix|update|share|deliver|create)\b/i.test(
      cleaned
    );
    if (!isBullet && !hasActionCue) continue;

    const lower = cleaned.toLowerCase();
    let priority: "Low" | "Medium" | "High" | "Urgent" = "Medium";
    if (lower.includes("urgent") || lower.includes("asap") || lower.includes("immediately")) {
      priority = "Urgent";
    } else if (lower.includes("high") || lower.includes("critical") || lower.includes("deadline")) {
      priority = "High";
    } else if (lower.includes("low") || lower.includes("later") || lower.includes("optional")) {
      priority = "Low";
    }

    let dueDays = 3;
    if (lower.includes("today") || lower.includes("asap") || lower.includes("urgent")) {
      dueDays = 0;
    } else if (lower.includes("tomorrow")) {
      dueDays = 1;
    } else if (lower.includes("next week")) {
      dueDays = 7;
    }

    tasks.push({
      title: cleaned.slice(0, 140),
      priority,
      dueDays,
    });
    if (tasks.length >= 12) break;
  }

  return tasks;
}

function matchKbArticles(
  text: string,
  articles: Array<{ id: string; title: string; slug: string; category: string; content: string }>
) {
  const tokens = Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 4)
    )
  );
  if (tokens.length === 0) return [];

  return articles
    .map((a) => {
      const hay = `${a.title} ${a.category} ${a.content}`.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) hits += 1;
      }
      return { article: a, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3)
    .map((x) => ({
      id: x.article.id,
      title: x.article.title,
      slug: x.article.slug,
      category: x.article.category,
      relevanceHits: x.hits,
    }));
}

// ─── POST: Action dispatcher ────────────────────────────────────────────────

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const config = await getAiConfig();

  // ── 1. lead_score ─────────────────────────────────────────────────────────
  if (action === "lead_score") {
    const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required." }, { status: 400 });
    }

    const lead = await db.lead.findUnique({
      where: { id: leadId },
      include: {
        status: { select: { name: true } },
        source: { select: { name: true } },
      },
    });
    if (!lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }

    if (!config.isConfigured) {
      const scored = scoreLeadDeterministic(lead);
      await db.lead.update({
        where: { id: lead.id },
        data: { aiScore: scored.score, aiSummary: scored.summary },
      });
      await logAiPrompt({
        userId: auth.user.id,
        feature: "lead_score",
        provider: config.provider,
        model: config.model,
        prompt: `Score lead ${lead.id} (${lead.name})`,
        response: scored.summary,
        status: "unconfigured",
        durationMs: 0,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: "unconfigured",
        method: "rule_based",
        leadId: lead.id,
        score: scored.score,
        summary: scored.summary,
        reasons: scored.reasons,
        provider: config.provider,
        model: config.model,
        durationMs: 0,
        note: AI_UNCONFIGURED_NOTE,
      });
    }

    const promptPayload = JSON.stringify({
      name: lead.name,
      title: lead.title,
      company: lead.company,
      emailProvided: Boolean(lead.email),
      phoneProvided: Boolean(lead.phone),
      website: lead.website,
      value: lead.value,
      status: lead.status?.name ?? null,
      source: lead.source?.name ?? null,
      description: lead.description,
      tags: lead.tags,
      isLost: lead.isLost,
      isJunk: lead.isJunk,
      gdprConsent: lead.gdprConsent,
      converted: Boolean(lead.convertedAt),
    });

    const aiRes = await callAi({
      system:
        'You are a B2B CRM lead scoring engine. Return strict JSON: {"score": integer 0-100, "summary": string (max 240 chars), "reasons": string[]}.',
      prompt: `Score this lead:\n${promptPayload}`,
      maxTokens: 300,
      temperature: 0.1,
      jsonMode: true,
    });

    if (aiRes.status !== "success") {
      const scored = scoreLeadDeterministic(lead);
      await db.lead.update({
        where: { id: lead.id },
        data: { aiScore: scored.score, aiSummary: scored.summary },
      });
      await logAiPrompt({
        userId: auth.user.id,
        feature: "lead_score",
        provider: aiRes.provider,
        model: aiRes.model,
        prompt: `Score lead ${lead.id} (${lead.name})`,
        response: aiRes.error || scored.summary,
        status: aiRes.status,
        durationMs: aiRes.durationMs,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: aiRes.status,
        method: "rule_based",
        leadId: lead.id,
        score: scored.score,
        summary: scored.summary,
        reasons: scored.reasons,
        provider: aiRes.provider,
        model: aiRes.model,
        durationMs: aiRes.durationMs,
        error: aiRes.error,
      });
    }

    const parsed = safeParseJson<{ score?: number; summary?: string; reasons?: string[] }>(
      aiRes.content
    );
    const score =
      typeof parsed?.score === "number" && Number.isFinite(parsed.score)
        ? Math.min(100, Math.max(0, Math.round(parsed.score)))
        : scoreLeadDeterministic(lead).score;
    const summary =
      typeof parsed?.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : aiRes.content.slice(0, 280);
    const reasons = Array.isArray(parsed?.reasons)
      ? parsed.reasons.filter((r): r is string => typeof r === "string")
      : [];

    await db.lead.update({
      where: { id: lead.id },
      data: { aiScore: score, aiSummary: summary },
    });

    await logAiPrompt({
      userId: auth.user.id,
      feature: "lead_score",
      provider: aiRes.provider,
      model: aiRes.model,
      prompt: `Score lead ${lead.id} (${lead.name})`,
      response: summary,
      status: "success",
      durationMs: aiRes.durationMs,
      redactKey: config.apiKey,
    });

    return NextResponse.json({
      status: "success",
      method: "llm",
      leadId: lead.id,
      score,
      summary,
      reasons,
      provider: aiRes.provider,
      model: aiRes.model,
      durationMs: aiRes.durationMs,
    });
  }

  // ── 2. draft_sales ────────────────────────────────────────────────────────
  if (action === "draft_sales") {
    const type = typeof body.type === "string" ? body.type.trim() : "proposal";
    const context =
      typeof body.context === "string"
        ? body.context.trim()
        : body.context
          ? JSON.stringify(body.context)
          : "";

    if (!context) {
      return NextResponse.json({ error: "context is required." }, { status: 400 });
    }

    if (!config.isConfigured) {
      await logAiPrompt({
        userId: auth.user.id,
        feature: "draft_sales",
        provider: config.provider,
        model: config.model,
        prompt: `type=${type} | ${context}`,
        response: AI_UNCONFIGURED_NOTE,
        status: "unconfigured",
        durationMs: 0,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: "unconfigured",
        type,
        draft: "",
        provider: config.provider,
        model: config.model,
        durationMs: 0,
        note: AI_UNCONFIGURED_NOTE,
      });
    }

    const aiRes = await callAi({
      system:
        "You are a professional B2B sales writer for Logimetrix CRM. Draft crisp, polite, ready-to-send text. Do not invent pricing or dates that are not in the provided context.",
      prompt: `Document type: ${type}\nContext:\n${context}\n\nWrite the complete draft now.`,
      maxTokens: 900,
      temperature: 0.4,
    });

    await logAiPrompt({
      userId: auth.user.id,
      feature: "draft_sales",
      provider: aiRes.provider,
      model: aiRes.model,
      prompt: `type=${type} | ${context}`,
      response: aiRes.status === "success" ? aiRes.content : aiRes.error || "",
      status: aiRes.status,
      durationMs: aiRes.durationMs,
      redactKey: config.apiKey,
    });

    return NextResponse.json({
      status: aiRes.status,
      type,
      draft: aiRes.content,
      provider: aiRes.provider,
      model: aiRes.model,
      durationMs: aiRes.durationMs,
      ...(aiRes.error ? { error: aiRes.error } : {}),
    });
  }

  // ── 3. ticket_triage ──────────────────────────────────────────────────────
  if (action === "ticket_triage") {
    const ticketId = typeof body.ticketId === "string" ? body.ticketId.trim() : "";
    if (!ticketId) {
      return NextResponse.json({ error: "ticketId is required." }, { status: 400 });
    }

    const [ticket, kbArticles] = await Promise.all([
      db.ticket.findUnique({
        where: { id: ticketId },
        include: {
          department: { select: { name: true } },
          status: { select: { name: true } },
          priority: { select: { name: true } },
          service: { select: { name: true } },
          customer: { select: { company: true } },
          replies: { orderBy: { createdAt: "asc" } },
        },
      }),
      db.kBArticle.findMany({
        where: { published: true },
        select: { id: true, title: true, slug: true, category: true, content: true },
        take: 50,
      }),
    ]);

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    }

    const threadText = [
      `Subject: ${ticket.subject}`,
      `Message: ${ticket.message}`,
      ...ticket.replies.map(
        (r) => `[${r.isStaff ? "Staff" : "Customer"} - ${r.authorName}]: ${r.message}`
      ),
    ].join("\n");

    const matchedKb = matchKbArticles(threadText, kbArticles);

    if (!config.isConfigured) {
      const lower = threadText.toLowerCase();
      const suggestedPriority =
        lower.includes("urgent") || lower.includes("down") || lower.includes("outage")
          ? "High"
          : ticket.priority?.name || "Medium";
      const summary = `[Rule-based] Ticket ${ticket.number} has ${ticket.replies.length} repl${
        ticket.replies.length === 1 ? "y" : "ies"
      }. Current status: ${ticket.status?.name || "Open"}. Matched ${matchedKb.length} KB article(s).`;

      await db.ticket.update({
        where: { id: ticket.id },
        data: { aiSummary: summary },
      });

      await logAiPrompt({
        userId: auth.user.id,
        feature: "ticket_triage",
        provider: config.provider,
        model: config.model,
        prompt: `Triage ticket ${ticket.number}`,
        response: summary,
        status: "unconfigured",
        durationMs: 0,
        redactKey: config.apiKey,
      });

      return NextResponse.json({
        status: "unconfigured",
        method: "rule_based",
        ticketId: ticket.id,
        summary,
        suggestedPriority,
        suggestedDepartment: ticket.department?.name || "General Support",
        suggestedReply: "",
        matchedKbArticles: matchedKb,
        provider: config.provider,
        model: config.model,
        durationMs: 0,
        note: AI_UNCONFIGURED_NOTE,
      });
    }

    const kbContext = matchedKb
      .map((m) => {
        const full = kbArticles.find((a) => a.id === m.id);
        return `Title: ${m.title} (slug: ${m.slug})\nContent: ${(full?.content || "").slice(0, 600)}`;
      })
      .join("\n---\n");

    const aiRes = await callAi({
      system:
        'You are a support triage assistant. Return strict JSON: {"summary": string, "suggestedPriority": string, "suggestedDepartment": string, "suggestedReply": string}. Ground the reply in the provided KB articles when relevant.',
      prompt: `Ticket ${ticket.number}\nCurrent department: ${ticket.department?.name || "None"}\nCurrent priority: ${ticket.priority?.name || "None"}\n\n${threadText}\n\nRelevant KB Articles:\n${kbContext || "None matched"}`,
      maxTokens: 700,
      temperature: 0.2,
      jsonMode: true,
    });

    if (aiRes.status !== "success") {
      await logAiPrompt({
        userId: auth.user.id,
        feature: "ticket_triage",
        provider: aiRes.provider,
        model: aiRes.model,
        prompt: `Triage ticket ${ticket.number}`,
        response: aiRes.error || "",
        status: aiRes.status,
        durationMs: aiRes.durationMs,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: aiRes.status,
        ticketId: ticket.id,
        summary: "",
        suggestedPriority: ticket.priority?.name || "Medium",
        suggestedDepartment: ticket.department?.name || "General Support",
        suggestedReply: "",
        matchedKbArticles: matchedKb,
        provider: aiRes.provider,
        model: aiRes.model,
        durationMs: aiRes.durationMs,
        error: aiRes.error,
      });
    }

    const parsed = safeParseJson<{
      summary?: string;
      suggestedPriority?: string;
      suggestedDepartment?: string;
      suggestedReply?: string;
    }>(aiRes.content);

    const summary = parsed?.summary?.trim() || aiRes.content.slice(0, 400);
    await db.ticket.update({
      where: { id: ticket.id },
      data: { aiSummary: summary },
    });

    await logAiPrompt({
      userId: auth.user.id,
      feature: "ticket_triage",
      provider: aiRes.provider,
      model: aiRes.model,
      prompt: `Triage ticket ${ticket.number}`,
      response: summary,
      status: "success",
      durationMs: aiRes.durationMs,
      redactKey: config.apiKey,
    });

    return NextResponse.json({
      status: "success",
      method: "llm",
      ticketId: ticket.id,
      summary,
      suggestedPriority: parsed?.suggestedPriority || ticket.priority?.name || "Medium",
      suggestedDepartment: parsed?.suggestedDepartment || ticket.department?.name || "General Support",
      suggestedReply: parsed?.suggestedReply || "",
      matchedKbArticles: matchedKb,
      provider: aiRes.provider,
      model: aiRes.model,
      durationMs: aiRes.durationMs,
    });
  }

  // ── 4. notes_to_tasks ─────────────────────────────────────────────────────
  if (action === "notes_to_tasks") {
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    if (!notes) {
      return NextResponse.json({ error: "notes text is required." }, { status: 400 });
    }

    if (!config.isConfigured) {
      const tasks = parseNotesDeterministic(notes);
      await logAiPrompt({
        userId: auth.user.id,
        feature: "notes_to_tasks",
        provider: config.provider,
        model: config.model,
        prompt: notes,
        response: JSON.stringify({ tasks }),
        status: "unconfigured",
        durationMs: 0,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: "unconfigured",
        method: "rule_based",
        tasks,
        provider: config.provider,
        model: config.model,
        durationMs: 0,
        note: AI_UNCONFIGURED_NOTE,
      });
    }

    const aiRes = await callAi({
      system:
        'Extract actionable tasks from meeting notes. Return strict JSON: {"tasks": [{"title": string, "priority": "Low" | "Medium" | "High" | "Urgent", "dueDays": integer >= 0}]}.',
      prompt: `Meeting notes:\n${notes}`,
      maxTokens: 700,
      temperature: 0.2,
      jsonMode: true,
    });

    if (aiRes.status !== "success") {
      const tasks = parseNotesDeterministic(notes);
      await logAiPrompt({
        userId: auth.user.id,
        feature: "notes_to_tasks",
        provider: aiRes.provider,
        model: aiRes.model,
        prompt: notes,
        response: aiRes.error || JSON.stringify({ tasks }),
        status: aiRes.status,
        durationMs: aiRes.durationMs,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: aiRes.status,
        method: "rule_based",
        tasks,
        provider: aiRes.provider,
        model: aiRes.model,
        durationMs: aiRes.durationMs,
        error: aiRes.error,
      });
    }

    const parsed = safeParseJson<{
      tasks?: Array<{ title?: string; priority?: string; dueDays?: number }>;
    }>(aiRes.content);

    const validPriorities = new Set(["Low", "Medium", "High", "Urgent"]);
    const tasks = Array.isArray(parsed?.tasks)
      ? parsed.tasks
          .filter((t) => typeof t?.title === "string" && t.title.trim().length > 0)
          .map((t) => ({
            title: t.title!.trim().slice(0, 140),
            priority: (t.priority && validPriorities.has(t.priority) ? t.priority : "Medium") as
              | "Low"
              | "Medium"
              | "High"
              | "Urgent",
            dueDays:
              typeof t.dueDays === "number" && Number.isFinite(t.dueDays)
                ? Math.max(0, Math.round(t.dueDays))
                : 3,
          }))
      : parseNotesDeterministic(notes);

    await logAiPrompt({
      userId: auth.user.id,
      feature: "notes_to_tasks",
      provider: aiRes.provider,
      model: aiRes.model,
      prompt: notes,
      response: JSON.stringify({ tasks }),
      status: "success",
      durationMs: aiRes.durationMs,
      redactKey: config.apiKey,
    });

    return NextResponse.json({
      status: "success",
      method: "llm",
      tasks,
      provider: aiRes.provider,
      model: aiRes.model,
      durationMs: aiRes.durationMs,
    });
  }

  // ── 5. anomalies ──────────────────────────────────────────────────────────
  if (action === "anomalies") {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const logs = await db.activityLog.findMany({
      where: { createdAt: { gte: since } },
      select: {
        id: true,
        userId: true,
        userEmail: true,
        action: true,
        module: true,
        ipAddress: true,
        description: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const failedByKey = new Map<string, number>();
    const ipsByUser = new Map<string, Set<string>>();
    const exportsByUser = new Map<string, number>();

    for (const log of logs) {
      if (log.action === "login_failed") {
        const key = `${log.userEmail || "unknown"} @ ${log.ipAddress || "unknown"}`;
        failedByKey.set(key, (failedByKey.get(key) || 0) + 1);
      }
      if (log.action === "login" && log.ipAddress) {
        const userKey = log.userEmail || log.userId || "unknown";
        if (!ipsByUser.has(userKey)) ipsByUser.set(userKey, new Set());
        ipsByUser.get(userKey)!.add(log.ipAddress);
      }
      if (log.action === "export") {
        const userKey = log.userEmail || log.userId || "unknown";
        exportsByUser.set(userKey, (exportsByUser.get(userKey) || 0) + 1);
      }
    }

    const anomalies: Array<{
      type: "failed_login_spike" | "unusual_ips" | "high_export_volume";
      severity: "low" | "medium" | "high";
      subject: string;
      detail: string;
      count: number;
    }> = [];

    for (const [key, count] of failedByKey.entries()) {
      if (count >= 3) {
        anomalies.push({
          type: "failed_login_spike",
          severity: count >= 10 ? "high" : "medium",
          subject: key,
          detail: `${count} failed login attempts in the last 7 days.`,
          count,
        });
      }
    }

    for (const [userKey, ipSet] of ipsByUser.entries()) {
      if (ipSet.size >= 2) {
        anomalies.push({
          type: "unusual_ips",
          severity: ipSet.size >= 4 ? "high" : "low",
          subject: userKey,
          detail: `Logins observed from ${ipSet.size} distinct IPs: ${Array.from(ipSet).join(", ")}.`,
          count: ipSet.size,
        });
      }
    }

    for (const [userKey, count] of exportsByUser.entries()) {
      if (count >= 3) {
        anomalies.push({
          type: "high_export_volume",
          severity: count >= 10 ? "high" : "medium",
          subject: userKey,
          detail: `${count} data export actions recorded in the last 7 days.`,
          count,
        });
      }
    }

    const dbSummary =
      anomalies.length === 0
        ? `Scanned ${logs.length} activity log entries (last 7 days). No anomalies exceeded thresholds.`
        : `Scanned ${logs.length} activity log entries (last 7 days). Flagged ${anomalies.length} anomaly signal(s).`;

    if (!config.isConfigured) {
      await logAiPrompt({
        userId: auth.user.id,
        feature: "anomaly",
        provider: config.provider,
        model: config.model,
        prompt: "Scan ActivityLog (last 7 days) for anomalies",
        response: dbSummary,
        status: "unconfigured",
        durationMs: 0,
        redactKey: config.apiKey,
      });
      return NextResponse.json({
        status: "unconfigured",
        scannedCount: logs.length,
        anomalies,
        summary: dbSummary,
        provider: config.provider,
        model: config.model,
        durationMs: 0,
        note: AI_UNCONFIGURED_NOTE,
      });
    }

    const aiRes = await callAi({
      system:
        "You are a security analyst summarizing CRM audit log anomalies. Be concise, factual, and cite only the numbers provided.",
      prompt: `Scanned ${logs.length} activity log entries (last 7 days).\nAnomalies:\n${JSON.stringify(anomalies)}\n\nProvide a short risk assessment and recommended next steps.`,
      maxTokens: 450,
      temperature: 0.2,
    });

    await logAiPrompt({
      userId: auth.user.id,
      feature: "anomaly",
      provider: aiRes.provider,
      model: aiRes.model,
      prompt: "Scan ActivityLog (last 7 days) for anomalies",
      response: aiRes.status === "success" ? aiRes.content : aiRes.error || dbSummary,
      status: aiRes.status,
      durationMs: aiRes.durationMs,
      redactKey: config.apiKey,
    });

    return NextResponse.json({
      status: aiRes.status,
      scannedCount: logs.length,
      anomalies,
      summary: aiRes.status === "success" ? aiRes.content : dbSummary,
      provider: aiRes.provider,
      model: aiRes.model,
      durationMs: aiRes.durationMs,
      ...(aiRes.error ? { error: aiRes.error } : {}),
    });
  }

  return NextResponse.json(
    {
      error: `Unsupported action "${action}". Supported actions: lead_score, draft_sales, ticket_triage, notes_to_tasks, anomalies.`,
    },
    { status: 400 }
  );
}
