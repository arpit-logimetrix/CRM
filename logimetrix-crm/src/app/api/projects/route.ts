import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

const PROJECT_STATUSES = [
  "Not Started",
  "In Progress",
  "On Hold",
  "Cancelled",
  "Finished",
] as const;

export async function GET(req: Request) {
  const { error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "";
  const customerId = searchParams.get("customerId") || "";
  const q = (searchParams.get("q") || "").trim();

  const where: Record<string, unknown> = {};
  if (status && status !== "all") where.status = status;
  if (customerId && customerId !== "all") where.customerId = customerId;
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { description: { contains: q } },
      { tags: { contains: q } },
    ];
  }

  const [projects, allProjects, customers, staff] = await Promise.all([
    db.project.findMany({
      where,
      include: {
        customer: { select: { id: true, company: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, jobTitle: true } },
          },
        },
        milestones: {
          orderBy: { sortOrder: "asc" },
          include: { _count: { select: { tasks: true } } },
        },
        tasks: {
          select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueDate: true,
            milestoneId: true,
            assignedTo: { select: { id: true, name: true } },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.project.findMany({ select: { status: true, budget: true, progress: true } }),
    db.customer.findMany({
      select: { id: true, company: true },
      orderBy: { company: "asc" },
    }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, jobTitle: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const counts: Record<string, number> = { total: allProjects.length };
  for (const s of PROJECT_STATUSES) counts[s] = 0;
  let totalBudget = 0;
  let progressSum = 0;
  for (const p of allProjects) {
    counts[p.status] = (counts[p.status] || 0) + 1;
    totalBudget += p.budget || 0;
    progressSum += p.progress || 0;
  }

  return NextResponse.json({
    projects,
    customers,
    staff,
    stats: {
      counts,
      totalBudget,
      avgProgress: allProjects.length ? Math.round(progressSum / allProjects.length) : 0,
    },
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "create_project";
  const ip = getClientIp(req);

  try {
    if (action === "add_milestone") {
      const { projectId, name, description, dueDate, sortOrder } = body;
      if (!projectId || !name?.trim()) {
        return NextResponse.json({ error: "Project and milestone name are required." }, { status: 400 });
      }
      const milestone = await db.milestone.create({
        data: {
          projectId,
          name: name.trim(),
          description: description?.trim() || null,
          dueDate: dueDate ? new Date(dueDate) : null,
          sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
        },
        include: { _count: { select: { tasks: true } } },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "projects",
        entityId: projectId,
        description: `Added milestone "${milestone.name}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ milestone }, { status: 201 });
    }

    if (action === "add_member") {
      const { projectId, userId, role } = body;
      if (!projectId || !userId) {
        return NextResponse.json({ error: "Project and team member are required." }, { status: 400 });
      }
      const member = await db.projectMember.upsert({
        where: { projectId_userId: { projectId, userId } },
        update: { role: role?.trim() || "Member" },
        create: { projectId, userId, role: role?.trim() || "Member" },
        include: {
          user: { select: { id: true, name: true, email: true, jobTitle: true } },
        },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "update",
        module: "projects",
        entityId: projectId,
        description: `Assigned ${member.user.name} (${member.role}) to project`,
        ipAddress: ip,
      });
      return NextResponse.json({ member }, { status: 201 });
    }

    const {
      name,
      description,
      customerId,
      status,
      billingType,
      budget,
      progress,
      startDate,
      deadline,
      tags,
      memberIds,
    } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: "Project name is required." }, { status: 400 });
    }

    const project = await db.project.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        customerId: customerId || null,
        status: status || "Not Started",
        billingType: billingType || "Fixed Rate",
        budget: Number(budget) || 0,
        progress: Math.min(100, Math.max(0, Number(progress) || 0)),
        startDate: startDate ? new Date(startDate) : new Date(),
        deadline: deadline ? new Date(deadline) : null,
        tags: tags?.trim() || null,
        members: Array.isArray(memberIds) && memberIds.length > 0
          ? {
              create: memberIds.map((uid: string) => ({
                userId: uid,
                role: "Member",
              })),
            }
          : undefined,
      },
      include: {
        customer: { select: { id: true, company: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, jobTitle: true } },
          },
        },
        milestones: { include: { _count: { select: { tasks: true } } } },
        tasks: {
          select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueDate: true,
            milestoneId: true,
            assignedTo: { select: { id: true, name: true } },
          },
        },
      },
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "projects",
      entityId: project.id,
      description: `Created project "${project.name}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    console.error("POST /api/projects error:", err);
    return NextResponse.json({ error: "Failed to process project request." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "update_project";
  const ip = getClientIp(req);

  try {
    if (action === "update_milestone") {
      const { id, name, description, dueDate, sortOrder } = body;
      if (!id) return NextResponse.json({ error: "Milestone id is required." }, { status: 400 });
      const data: Record<string, unknown> = {};
      if (name !== undefined) data.name = String(name).trim();
      if (description !== undefined) data.description = description ? String(description).trim() : null;
      if (dueDate !== undefined) data.dueDate = dueDate ? new Date(dueDate) : null;
      if (sortOrder !== undefined) data.sortOrder = Number(sortOrder) || 0;

      const milestone = await db.milestone.update({
        where: { id },
        data,
        include: { _count: { select: { tasks: true } } },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "update",
        module: "projects",
        entityId: milestone.projectId,
        description: `Updated milestone "${milestone.name}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ milestone });
    }

    if (action === "update_member") {
      const { id, role } = body;
      if (!id) return NextResponse.json({ error: "Member id is required." }, { status: 400 });
      const member = await db.projectMember.update({
        where: { id },
        data: { role: role?.trim() || "Member" },
        include: {
          user: { select: { id: true, name: true, email: true, jobTitle: true } },
        },
      });
      return NextResponse.json({ member });
    }

    const { id } = body;
    if (!id) return NextResponse.json({ error: "Project id is required." }, { status: 400 });

    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.description !== undefined) data.description = body.description ? String(body.description).trim() : null;
    if (body.customerId !== undefined) data.customerId = body.customerId || null;
    if (body.status !== undefined) data.status = body.status;
    if (body.billingType !== undefined) data.billingType = body.billingType;
    if (body.budget !== undefined) data.budget = Number(body.budget) || 0;
    if (body.progress !== undefined) data.progress = Math.min(100, Math.max(0, Number(body.progress) || 0));
    if (body.startDate !== undefined) data.startDate = body.startDate ? new Date(body.startDate) : new Date();
    if (body.deadline !== undefined) data.deadline = body.deadline ? new Date(body.deadline) : null;
    if (body.tags !== undefined) data.tags = body.tags ? String(body.tags).trim() : null;

    const project = await db.project.update({
      where: { id },
      data,
      include: {
        customer: { select: { id: true, company: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, jobTitle: true } },
          },
        },
        milestones: {
          orderBy: { sortOrder: "asc" },
          include: { _count: { select: { tasks: true } } },
        },
        tasks: {
          select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueDate: true,
            milestoneId: true,
            assignedTo: { select: { id: true, name: true } },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "update",
      module: "projects",
      entityId: project.id,
      description: `Updated project "${project.name}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ project });
  } catch (err) {
    console.error("PATCH /api/projects error:", err);
    return NextResponse.json({ error: "Failed to update project." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id") || "";
  let type = searchParams.get("type") || "project";

  if (!id) {
    try {
      const body = await req.json();
      id = body.id || "";
      type = body.type || type;
    } catch {
      // ignore empty body
    }
  }

  if (!id) return NextResponse.json({ error: "ID is required." }, { status: 400 });
  const ip = getClientIp(req);

  try {
    if (type === "milestone") {
      const ms = await db.milestone.delete({ where: { id } });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "delete",
        module: "projects",
        entityId: ms.projectId,
        description: `Deleted milestone "${ms.name}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true });
    }

    if (type === "member") {
      const mem = await db.projectMember.delete({ where: { id } });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "delete",
        module: "projects",
        entityId: mem.projectId,
        description: `Removed project member`,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true });
    }

    const project = await db.project.delete({ where: { id } });
    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "delete",
      module: "projects",
      entityId: id,
      description: `Deleted project "${project.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/projects error:", err);
    return NextResponse.json({ error: "Failed to delete record." }, { status: 500 });
  }
}
