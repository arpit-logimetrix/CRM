import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";
import type { Prisma } from "@prisma/client";

interface VisitAttachment {
  name: string;
  url: string;
  mimeType: string;
  size: number;
  category?: string;
}

const VALID_ENTITY_TYPES = ["lead", "customer"] as const;
const VALID_STATUSES = ["Checked In", "Completed", "Cancelled"] as const;
const VALID_OUTCOMES = [
  "Interested",
  "Follow-Up Needed",
  "Closed Won",
  "No Response",
  "Not Interested",
] as const;

function parseAttachments(raw: string | null | undefined): VisitAttachment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function serializeAttachments(input: unknown): string {
  if (typeof input === "string") {
    try {
      const parsed = JSON.parse(input);
      return JSON.stringify(Array.isArray(parsed) ? parsed : []);
    } catch {
      return "[]";
    }
  }
  if (Array.isArray(input)) {
    return JSON.stringify(input);
  }
  return "[]";
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toDateOrNull(val: unknown): Date | null {
  if (!val || typeof val !== "string") return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatVisit(
  v: {
    id: string;
    salespersonId: string;
    salespersonName: string | null;
    entityType: string;
    entityId: string | null;
    entityName: string;
    location: string | null;
    latitude: number | null;
    longitude: number | null;
    checkInAt: Date;
    checkOutAt: Date | null;
    status: string;
    outcome: string | null;
    comments: string | null;
    attachments: string;
    followUpTaskId: string | null;
    createdAt: Date;
    updatedAt: Date;
  },
  taskMap?: Map<string, { id: string; title: string; status: string; dueDate: Date | null; priority: string }>
) {
  return {
    ...v,
    attachments: parseAttachments(v.attachments),
    followUpTask: v.followUpTaskId && taskMap ? taskMap.get(v.followUpTaskId) ?? null : null,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const salespersonId = (searchParams.get("salespersonId") || "").trim();
  const entityType = (searchParams.get("entityType") || "").trim();
  const status = (searchParams.get("status") || "").trim();
  const outcome = (searchParams.get("outcome") || "").trim();
  const from = (searchParams.get("from") || "").trim();
  const to = (searchParams.get("to") || "").trim();

  const where: Prisma.FieldVisitWhereInput = {};
  if (salespersonId) where.salespersonId = salespersonId;
  if (entityType) where.entityType = entityType;
  if (status) where.status = status;
  if (outcome) where.outcome = outcome;
  if (from || to) {
    const checkInFilter: Prisma.DateTimeFilter = {};
    if (from) {
      const f = new Date(from);
      if (!Number.isNaN(f.getTime())) {
        f.setHours(0, 0, 0, 0);
        checkInFilter.gte = f;
      }
    }
    if (to) {
      const t = new Date(to);
      if (!Number.isNaN(t.getTime())) {
        t.setHours(23, 59, 59, 999);
        checkInFilter.lte = t;
      }
    }
    if (checkInFilter.gte || checkInFilter.lte) {
      where.checkInAt = checkInFilter;
    }
  }
  if (q) {
    where.OR = [
      { entityName: { contains: q } },
      { salespersonName: { contains: q } },
      { location: { contains: q } },
      { comments: { contains: q } },
      { outcome: { contains: q } },
    ];
  }

  const [visitsRaw, staff, leads, customers] = await Promise.all([
    db.fieldVisit.findMany({
      where,
      orderBy: { checkInAt: "desc" },
    }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, jobTitle: true },
      orderBy: { name: "asc" },
    }),
    db.lead.findMany({
      select: { id: true, name: true, company: true, city: true, phone: true },
      orderBy: { name: "asc" },
      take: 300,
    }),
    db.customer.findMany({
      select: { id: true, company: true, billingCity: true, phone: true },
      orderBy: { company: "asc" },
      take: 300,
    }),
  ]);

  const taskIds = Array.from(
    new Set(visitsRaw.map((v) => v.followUpTaskId).filter((id): id is string => Boolean(id)))
  );
  const linkedTasks = taskIds.length
    ? await db.task.findMany({
        where: { id: { in: taskIds } },
        select: { id: true, title: true, status: true, dueDate: true, priority: true },
      })
    : [];
  const taskMap = new Map(linkedTasks.map((t) => [t.id, t]));

  const staffMap = new Map(staff.map((s) => [s.id, s.name]));
  const visits = visitsRaw.map((v) => formatVisit(v, taskMap));

  // Build summary metrics from the filtered result set
  let checkedIn = 0;
  let completed = 0;
  let cancelled = 0;
  let pendingFollowUps = 0;

  const outcomeCounts = new Map<string, number>();
  const spMap = new Map<
    string,
    {
      salespersonId: string;
      salespersonName: string;
      total: number;
      checkedIn: number;
      completed: number;
      interested: number;
      followUpNeeded: number;
      closedWon: number;
      pendingFollowUps: number;
    }
  >();

  for (const v of visitsRaw) {
    if (v.status === "Checked In") checkedIn++;
    else if (v.status === "Completed") completed++;
    else if (v.status === "Cancelled") cancelled++;

    const task = v.followUpTaskId ? taskMap.get(v.followUpTaskId) : undefined;
    const isPendingFollowUp =
      (v.outcome === "Follow-Up Needed" && !v.followUpTaskId) ||
      Boolean(task && task.status !== "Complete");
    if (isPendingFollowUp) pendingFollowUps++;

    const outcomeKey = v.outcome || "Unrecorded";
    outcomeCounts.set(outcomeKey, (outcomeCounts.get(outcomeKey) ?? 0) + 1);

    const spName = v.salespersonName || staffMap.get(v.salespersonId) || "Unknown";
    let row = spMap.get(v.salespersonId);
    if (!row) {
      row = {
        salespersonId: v.salespersonId,
        salespersonName: spName,
        total: 0,
        checkedIn: 0,
        completed: 0,
        interested: 0,
        followUpNeeded: 0,
        closedWon: 0,
        pendingFollowUps: 0,
      };
      spMap.set(v.salespersonId, row);
    }
    row.total++;
    if (v.status === "Checked In") row.checkedIn++;
    if (v.status === "Completed") row.completed++;
    if (v.outcome === "Interested") row.interested++;
    if (v.outcome === "Follow-Up Needed") row.followUpNeeded++;
    if (v.outcome === "Closed Won") row.closedWon++;
    if (isPendingFollowUp) row.pendingFollowUps++;
  }

  const byOutcome = Array.from(outcomeCounts.entries())
    .map(([label, count]) => ({ outcome: label, count }))
    .sort((a, b) => b.count - a.count);

  const bySalesperson = Array.from(spMap.values()).sort((a, b) => b.total - a.total);

  return NextResponse.json({
    visits,
    staff,
    leads,
    customers,
    currentUser: { id: auth.user.id, name: auth.user.name, isAdmin: auth.user.isAdmin },
    summary: {
      totalVisits: visitsRaw.length,
      checkedIn,
      completed,
      cancelled,
      pendingFollowUps,
      bySalesperson,
      byOutcome,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Action: create a linked follow-up CRM Task from a FieldVisit
  if (body.action === "create_follow_up") {
    const visitId = String(body.visitId || body.id || "").trim();
    if (!visitId) {
      return NextResponse.json({ error: "visitId is required." }, { status: 400 });
    }
    const visit = await db.fieldVisit.findUnique({ where: { id: visitId } });
    if (!visit) {
      return NextResponse.json({ error: "Field visit not found." }, { status: 404 });
    }

    const dueDate = toDateOrNull(body.dueDate) ?? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const title = String(body.title || `Follow up: ${visit.entityName}`).trim();
    const priority = ["Low", "Medium", "High", "Urgent"].includes(String(body.priority))
      ? String(body.priority)
      : "Medium";
    const assignedToId = String(body.assignedToId || visit.salespersonId || auth.user.id).trim();
    const defaultDesc = [
      `Follow-up from field visit with ${visit.entityName} (${visit.entityType}).`,
      visit.location ? `Location: ${visit.location}` : null,
      visit.outcome ? `Visit outcome: ${visit.outcome}` : null,
      visit.comments ? `Notes: ${visit.comments}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const task = await db.task.create({
      data: {
        title,
        description: body.description ? String(body.description).trim() : defaultDesc,
        status: "Not Started",
        priority,
        relationType: visit.entityType === "customer" ? "customer" : "lead",
        relationId: visit.entityId || null,
        assignedToId: assignedToId || null,
        dueDate,
      },
      select: { id: true, title: true, status: true, priority: true, dueDate: true },
    });

    const updated = await db.fieldVisit.update({
      where: { id: visit.id },
      data: { followUpTaskId: task.id },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "field_sales",
      entityId: visit.id,
      description: `Created follow-up task "${task.title}" from visit to ${visit.entityName}`,
      ipAddress: ip,
      metadata: { taskId: task.id },
    });

    const taskMap = new Map([[task.id, task]]);
    return NextResponse.json({ visit: formatVisit(updated, taskMap), task }, { status: 201 });
  }

  // Default POST: Check-in / create a new FieldVisit
  const entityName = String(body.entityName || "").trim();
  if (!entityName) {
    return NextResponse.json({ error: "Client / Lead name is required." }, { status: 400 });
  }

  const entityType = VALID_ENTITY_TYPES.includes(body.entityType as (typeof VALID_ENTITY_TYPES)[number])
    ? String(body.entityType)
    : "lead";
  const status = VALID_STATUSES.includes(body.status as (typeof VALID_STATUSES)[number])
    ? String(body.status)
    : "Checked In";
  const outcomeRaw = body.outcome ? String(body.outcome).trim() : null;
  const outcome = outcomeRaw && VALID_OUTCOMES.includes(outcomeRaw as (typeof VALID_OUTCOMES)[number])
    ? outcomeRaw
    : outcomeRaw || null;

  const salespersonId = String(body.salespersonId || auth.user.id).trim();
  let salespersonName = body.salespersonName ? String(body.salespersonName).trim() : "";
  if (!salespersonName) {
    const sp = await db.user.findUnique({ where: { id: salespersonId }, select: { name: true } });
    salespersonName = sp?.name || auth.user.name;
  }

  const checkInAt = toDateOrNull(body.checkInAt) ?? new Date();
  const checkOutAt =
    status === "Completed" ? toDateOrNull(body.checkOutAt) ?? new Date() : toDateOrNull(body.checkOutAt);

  const created = await db.fieldVisit.create({
    data: {
      salespersonId,
      salespersonName,
      entityType,
      entityId: body.entityId ? String(body.entityId).trim() : null,
      entityName,
      location: body.location ? String(body.location).trim() : null,
      latitude: toNumOrNull(body.latitude),
      longitude: toNumOrNull(body.longitude),
      checkInAt,
      checkOutAt,
      status,
      outcome,
      comments: body.comments ? String(body.comments).trim() : null,
      attachments: serializeAttachments(body.attachments),
    },
  });

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "create",
    module: "field_sales",
    entityId: created.id,
    description: `Logged field visit check-in for ${created.entityName} (${created.status})`,
    ipAddress: ip,
  });

  return NextResponse.json({ visit: formatVisit(created) }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = String(body.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Visit id is required." }, { status: 400 });
  }

  const existing = await db.fieldVisit.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Field visit not found." }, { status: 404 });
  }

  const data: Prisma.FieldVisitUpdateInput = {};
  const isCheckOut = body.action === "check_out";

  if (body.entityType !== undefined && VALID_ENTITY_TYPES.includes(body.entityType as (typeof VALID_ENTITY_TYPES)[number])) {
    data.entityType = String(body.entityType);
  }
  if (body.entityId !== undefined) {
    data.entityId = body.entityId ? String(body.entityId).trim() : null;
  }
  if (body.entityName !== undefined) {
    const name = String(body.entityName).trim();
    if (!name) return NextResponse.json({ error: "entityName cannot be empty." }, { status: 400 });
    data.entityName = name;
  }
  if (body.salespersonId !== undefined) {
    const spId = String(body.salespersonId).trim();
    if (spId) {
      data.salespersonId = spId;
      if (body.salespersonName === undefined) {
        const sp = await db.user.findUnique({ where: { id: spId }, select: { name: true } });
        if (sp) data.salespersonName = sp.name;
      }
    }
  }
  if (body.salespersonName !== undefined) {
    data.salespersonName = body.salespersonName ? String(body.salespersonName).trim() : null;
  }
  if (body.location !== undefined) {
    data.location = body.location ? String(body.location).trim() : null;
  }
  if (body.latitude !== undefined) {
    data.latitude = toNumOrNull(body.latitude);
  }
  if (body.longitude !== undefined) {
    data.longitude = toNumOrNull(body.longitude);
  }
  if (body.checkInAt !== undefined) {
    const d = toDateOrNull(body.checkInAt);
    if (d) data.checkInAt = d;
  }
  if (isCheckOut) {
    data.status = "Completed";
    data.checkOutAt = toDateOrNull(body.checkOutAt) ?? new Date();
  } else {
    if (body.status !== undefined && VALID_STATUSES.includes(body.status as (typeof VALID_STATUSES)[number])) {
      data.status = String(body.status);
    }
    if (body.checkOutAt !== undefined) {
      data.checkOutAt = toDateOrNull(body.checkOutAt);
    }
  }
  if (body.outcome !== undefined) {
    data.outcome = body.outcome ? String(body.outcome).trim() : null;
  }
  if (body.comments !== undefined) {
    data.comments = body.comments ? String(body.comments).trim() : null;
  }
  if (body.attachments !== undefined) {
    data.attachments = serializeAttachments(body.attachments);
  }
  if (body.followUpTaskId !== undefined) {
    data.followUpTaskId = body.followUpTaskId ? String(body.followUpTaskId).trim() : null;
  }

  const updated = await db.fieldVisit.update({
    where: { id },
    data,
  });

  const taskMap = new Map<string, { id: string; title: string; status: string; dueDate: Date | null; priority: string }>();
  if (updated.followUpTaskId) {
    const task = await db.task.findUnique({
      where: { id: updated.followUpTaskId },
      select: { id: true, title: true, status: true, dueDate: true, priority: true },
    });
    if (task) taskMap.set(task.id, task);
  }

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "update",
    module: "field_sales",
    entityId: updated.id,
    description: isCheckOut
      ? `Checked out of field visit for ${updated.entityName}${updated.outcome ? ` (${updated.outcome})` : ""}`
      : `Updated field visit for ${updated.entityName}`,
    ipAddress: ip,
  });

  return NextResponse.json({ visit: formatVisit(updated, taskMap) });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Visit id is required." }, { status: 400 });
  }

  const existing = await db.fieldVisit.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Field visit not found." }, { status: 404 });
  }

  await db.fieldVisit.delete({ where: { id } });
  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "delete",
    module: "field_sales",
    entityId: id,
    description: `Deleted field visit for ${existing.entityName}`,
    ipAddress: ip,
  });

  return NextResponse.json({ deleted: true });
}
