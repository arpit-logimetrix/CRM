import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const tab = searchParams.get("tab") || "calendar";

  if (tab === "calendar") {
    const entitiesParam = searchParams.get("entities");
    const enabled = new Set(
      entitiesParam
        ? entitiesParam.split(",").map((s) => s.trim()).filter(Boolean)
        : ["event", "task", "project", "invoice", "estimate", "proposal", "contract", "reminder"]
    );

    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");
    const startDate = startParam ? new Date(startParam) : null;
    const endDate = endParam ? new Date(endParam) : null;
    const dateFilter =
      startDate && !Number.isNaN(startDate.getTime()) && endDate && !Number.isNaN(endDate.getTime())
        ? { gte: startDate, lte: endDate }
        : undefined;

    const [events, tasks, projects, invoices, estimates, proposals, contracts, reminders] =
      await Promise.all([
        enabled.has("event")
          ? db.calendarEvent.findMany({
              where: {
                AND: [
                  { OR: [{ isPublic: true }, { userId: auth.user.id }] },
                  ...(dateFilter ? [{ startAt: dateFilter }] : []),
                ],
              },
              orderBy: { startAt: "asc" },
              include: { user: { select: { id: true, name: true } } },
            })
          : [],
        enabled.has("task")
          ? db.task.findMany({
              where: { dueDate: dateFilter ?? { not: null } },
              select: { id: true, title: true, status: true, priority: true, dueDate: true },
              take: 200,
            })
          : [],
        enabled.has("project")
          ? db.project.findMany({
              where: { deadline: dateFilter ?? { not: null } },
              select: { id: true, name: true, status: true, deadline: true },
              take: 200,
            })
          : [],
        enabled.has("invoice")
          ? db.invoice.findMany({
              where: { dueDate: dateFilter ?? { not: null } },
              select: { id: true, number: true, status: true, total: true, currency: true, dueDate: true },
              take: 200,
            })
          : [],
        enabled.has("estimate")
          ? db.estimate.findMany({
              where: { expiryDate: dateFilter ?? { not: null } },
              select: { id: true, number: true, status: true, total: true, currency: true, expiryDate: true },
              take: 200,
            })
          : [],
        enabled.has("proposal")
          ? db.proposal.findMany({
              where: { validUntil: dateFilter ?? { not: null } },
              select: { id: true, number: true, subject: true, status: true, validUntil: true },
              take: 200,
            })
          : [],
        enabled.has("contract")
          ? db.contract.findMany({
              where: { endDate: dateFilter ?? { not: null } },
              select: { id: true, subject: true, status: true, endDate: true },
              take: 200,
            })
          : [],
        enabled.has("reminder")
          ? db.reminder.findMany({
              where: {
                AND: [
                  { OR: [{ userId: auth.user.id }, { userId: null }] },
                  ...(dateFilter ? [{ remindAt: dateFilter }] : []),
                ],
              },
              select: { id: true, description: true, entityType: true, remindAt: true, notified: true },
              take: 200,
            })
          : [],
      ]);

    const items = [
      ...events.map((e) => ({
        id: e.id,
        type: "event" as const,
        title: e.title,
        description: e.description,
        date: e.startAt.toISOString(),
        endAt: e.endAt?.toISOString() ?? null,
        color: e.color || "#171717",
        isPublic: e.isPublic,
        reminderMin: e.reminderMin,
        href: null,
        editable: true,
      })),
      ...tasks.map((t) => ({
        id: `task-${t.id}`,
        type: "task" as const,
        title: `Task: ${t.title}`,
        description: `${t.status} · ${t.priority}`,
        date: t.dueDate!.toISOString(),
        endAt: null,
        color: "#2563EB",
        isPublic: true,
        reminderMin: null,
        href: "/tasks",
        editable: false,
      })),
      ...projects.map((p) => ({
        id: `project-${p.id}`,
        type: "project" as const,
        title: `Project: ${p.name}`,
        description: p.status,
        date: p.deadline!.toISOString(),
        endAt: null,
        color: "#7C3AED",
        isPublic: true,
        reminderMin: null,
        href: "/projects",
        editable: false,
      })),
      ...invoices.map((i) => ({
        id: `invoice-${i.id}`,
        type: "invoice" as const,
        title: `Invoice due: ${i.number}`,
        description: `${i.status}`,
        date: i.dueDate!.toISOString(),
        endAt: null,
        color: "#DC2626",
        isPublic: true,
        reminderMin: null,
        href: "/sales?tab=invoices",
        editable: false,
      })),
      ...estimates.map((e) => ({
        id: `estimate-${e.id}`,
        type: "estimate" as const,
        title: `Estimate exp: ${e.number}`,
        description: `${e.status}`,
        date: e.expiryDate!.toISOString(),
        endAt: null,
        color: "#D97706",
        isPublic: true,
        reminderMin: null,
        href: "/sales?tab=estimates",
        editable: false,
      })),
      ...proposals.map((p) => ({
        id: `proposal-${p.id}`,
        type: "proposal" as const,
        title: `Proposal: ${p.number}`,
        description: p.subject,
        date: p.validUntil!.toISOString(),
        endAt: null,
        color: "#0891B2",
        isPublic: true,
        reminderMin: null,
        href: "/sales?tab=proposals",
        editable: false,
      })),
      ...contracts.map((c) => ({
        id: `contract-${c.id}`,
        type: "contract" as const,
        title: `Contract end: ${c.subject}`,
        description: c.status,
        date: c.endDate!.toISOString(),
        endAt: null,
        color: "#059669",
        isPublic: true,
        reminderMin: null,
        href: "/contracts",
        editable: false,
      })),
      ...reminders.map((r) => ({
        id: `reminder-${r.id}`,
        type: "reminder" as const,
        title: `Reminder: ${r.description}`,
        description: r.entityType,
        date: r.remindAt.toISOString(),
        endAt: null,
        color: "#EA580C",
        isPublic: false,
        reminderMin: null,
        href: null,
        editable: false,
      })),
    ];

    return NextResponse.json({ events, items });
  }

  if (tab === "announcements") {
    const announcements = await db.announcement.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ announcements });
  }

  if (tab === "media") {
    const search = (searchParams.get("search") || "").trim();
    const attachments = await db.attachment.findMany({
      where: search
        ? {
            OR: [
              { fileName: { contains: search } },
              { entityType: { contains: search } },
            ],
          }
        : undefined,
      orderBy: { createdAt: "desc" },
      include: { uploadedBy: { select: { id: true, name: true, email: true } } },
      take: 200,
    });
    return NextResponse.json({ attachments });
  }

  if (tab === "activity") {
    const action = (searchParams.get("action") || "").trim();
    const moduleFilter = (searchParams.get("module") || "").trim();
    const search = (searchParams.get("search") || "").trim();
    const limit = Math.min(300, Math.max(10, Number(searchParams.get("limit")) || 100));

    const logs = await db.activityLog.findMany({
      where: {
        ...(action ? { action } : {}),
        ...(moduleFilter ? { module: moduleFilter } : {}),
        ...(search
          ? {
              OR: [
                { description: { contains: search } },
                { userEmail: { contains: search } },
                { ipAddress: { contains: search } },
                { module: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ logs });
  }

  if (tab === "bulk") {
    const [invoices, estimates, proposals, contracts] = await Promise.all([
      db.invoice.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { customer: { select: { company: true } } },
      }),
      db.estimate.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { customer: { select: { company: true } } },
      }),
      db.proposal.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { customer: { select: { company: true } } },
      }),
      db.contract.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { customer: { select: { company: true } } },
      }),
    ]);
    return NextResponse.json({ invoices, estimates, proposals, contracts });
  }

  return NextResponse.json({ error: "Unknown tab parameter." }, { status: 400 });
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

  const type = String(body.type || "event");

  if (type === "event") {
    const title = String(body.title || "").trim();
    const startAt = body.startAt ? new Date(String(body.startAt)) : null;
    if (!title || !startAt || Number.isNaN(startAt.getTime())) {
      return NextResponse.json({ error: "Title and valid startAt are required." }, { status: 400 });
    }
    const endAt = body.endAt ? new Date(String(body.endAt)) : null;
    const event = await db.calendarEvent.create({
      data: {
        title,
        description: body.description ? String(body.description) : null,
        color: String(body.color || "#171717"),
        isPublic: body.isPublic !== false,
        startAt,
        endAt: endAt && !Number.isNaN(endAt.getTime()) ? endAt : null,
        reminderMin: body.reminderMin !== undefined && body.reminderMin !== "" && body.reminderMin !== null
          ? Number(body.reminderMin)
          : null,
        userId: auth.user.id,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "calendar",
      entityId: event.id,
      description: `Created calendar event "${event.title}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ event }, { status: 201 });
  }

  if (type === "announcement") {
    const name = String(body.name || "").trim();
    const message = String(body.message || "").trim();
    if (!name || !message) {
      return NextResponse.json({ error: "Name and message are required." }, { status: 400 });
    }
    const announcement = await db.announcement.create({
      data: {
        name,
        message,
        showToStaff: body.showToStaff !== false,
        showName: body.showName !== false,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "announcements",
      entityId: announcement.id,
      description: `Created announcement "${announcement.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ announcement }, { status: 201 });
  }

  return NextResponse.json({ error: "Invalid type." }, { status: 400 });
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

  const type = String(body.type || "event");
  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (type === "event") {
    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = String(body.title).trim();
    if (body.description !== undefined) data.description = body.description ? String(body.description) : null;
    if (body.color !== undefined) data.color = String(body.color);
    if (body.isPublic !== undefined) data.isPublic = Boolean(body.isPublic);
    if (body.startAt) {
      const d = new Date(String(body.startAt));
      if (!Number.isNaN(d.getTime())) data.startAt = d;
    }
    if (body.endAt !== undefined) {
      if (!body.endAt) data.endAt = null;
      else {
        const d = new Date(String(body.endAt));
        if (!Number.isNaN(d.getTime())) data.endAt = d;
      }
    }
    if (body.reminderMin !== undefined) {
      data.reminderMin = body.reminderMin === "" || body.reminderMin === null ? null : Number(body.reminderMin);
    }
    const event = await db.calendarEvent.update({ where: { id }, data });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "calendar",
      entityId: id,
      description: `Updated calendar event "${event.title}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ event });
  }

  if (type === "announcement") {
    const announcement = await db.announcement.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.message !== undefined ? { message: String(body.message).trim() } : {}),
        ...(body.showToStaff !== undefined ? { showToStaff: Boolean(body.showToStaff) } : {}),
        ...(body.showName !== undefined ? { showName: Boolean(body.showName) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "announcements",
      entityId: id,
      description: `Updated announcement "${announcement.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ announcement });
  }

  return NextResponse.json({ error: "Invalid type." }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "event";
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (type === "event") {
    await db.calendarEvent.delete({ where: { id } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "calendar",
      entityId: id,
      description: "Deleted calendar event",
      ipAddress: ip,
    });
    return NextResponse.json({ deleted: true });
  }

  if (type === "announcement") {
    await db.announcement.delete({ where: { id } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "announcements",
      entityId: id,
      description: "Deleted announcement",
      ipAddress: ip,
    });
    return NextResponse.json({ deleted: true });
  }

  return NextResponse.json({ error: "Invalid type." }, { status: 400 });
}
