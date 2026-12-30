import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

const TASK_INCLUDE = {
  project: { select: { id: true, name: true } },
  milestone: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
  checklists: { orderBy: { sortOrder: "asc" as const } },
  comments: {
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" as const },
  },
  followers: {
    include: { user: { select: { id: true, name: true, email: true } } },
  },
  timesheets: {
    include: { user: { select: { id: true, name: true } } },
    orderBy: { startTime: "desc" as const },
  },
};

export async function GET(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "";
  const priority = searchParams.get("priority") || "";
  const projectId = searchParams.get("projectId") || "";
  const assignedToId = searchParams.get("assignedToId") || "";
  const q = (searchParams.get("q") || "").trim();

  const where: Record<string, unknown> = {};
  if (status && status !== "all") where.status = status;
  if (priority && priority !== "all") where.priority = priority;
  if (projectId && projectId !== "all") where.projectId = projectId;
  if (assignedToId && assignedToId !== "all") where.assignedToId = assignedToId;
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { description: { contains: q } },
      { tags: { contains: q } },
    ];
  }

  const [tasks, allTasks, projects, staff, checklistTemplates, timesheets] = await Promise.all([
    db.task.findMany({
      where,
      include: TASK_INCLUDE,
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
    }),
    db.task.findMany({ select: { status: true, priority: true } }),
    db.project.findMany({
      select: {
        id: true,
        name: true,
        milestones: { select: { id: true, name: true }, orderBy: { sortOrder: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, jobTitle: true },
      orderBy: { name: "asc" },
    }),
    db.checklistTemplate.findMany({ orderBy: { name: "asc" } }),
    db.timesheet.findMany({
      include: {
        task: {
          select: {
            id: true,
            title: true,
            billable: true,
            hourlyRate: true,
            project: { select: { id: true, name: true } },
          },
        },
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { startTime: "desc" },
      take: 250,
    }),
  ]);

  const statusCounts: Record<string, number> = { total: allTasks.length };
  for (const t of allTasks) {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
  }

  const now = Date.now();
  let totalLoggedSeconds = 0;
  let billableSeconds = 0;
  let billableAmount = 0;
  for (const ts of timesheets) {
    const end = ts.endTime ? new Date(ts.endTime).getTime() : now;
    const secs = Math.max(0, Math.floor((end - new Date(ts.startTime).getTime()) / 1000));
    totalLoggedSeconds += secs;
    if (ts.task?.billable) {
      billableSeconds += secs;
      billableAmount += (secs / 3600) * (ts.task.hourlyRate || 0);
    }
  }

  const activeTimers = timesheets.filter((ts) => !ts.endTime);

  return NextResponse.json({
    tasks,
    projects,
    staff,
    checklistTemplates,
    timesheets,
    activeTimers,
    currentUserId: user.id,
    stats: {
      statusCounts,
      totalLoggedSeconds,
      billableSeconds,
      billableAmount: Math.round(billableAmount * 100) / 100,
      activeTimerCount: activeTimers.length,
    },
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "create_task";
  const ip = getClientIp(req);

  try {
    if (action === "clone_task") {
      const { id } = body;
      if (!id) return NextResponse.json({ error: "Task id is required." }, { status: 400 });
      const orig = await db.task.findUnique({
        where: { id },
        include: { checklists: true, followers: true },
      });
      if (!orig) return NextResponse.json({ error: "Task not found." }, { status: 404 });

      const cloned = await db.task.create({
        data: {
          title: `${orig.title} (Copy)`,
          description: orig.description,
          status: orig.status,
          priority: orig.priority,
          billable: orig.billable,
          hourlyRate: orig.hourlyRate,
          isPublic: orig.isPublic,
          tags: orig.tags,
          relationType: orig.relationType,
          relationId: orig.relationId,
          projectId: orig.projectId,
          milestoneId: orig.milestoneId,
          assignedToId: orig.assignedToId,
          startDate: orig.startDate,
          dueDate: orig.dueDate,
          checklists: {
            create: orig.checklists.map((c) => ({
              description: c.description,
              completed: false,
              sortOrder: c.sortOrder,
            })),
          },
          followers: {
            create: orig.followers.map((f) => ({ userId: f.userId })),
          },
        },
        include: TASK_INCLUDE,
      });

      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "tasks",
        entityId: cloned.id,
        description: `Cloned task "${orig.title}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ task: cloned }, { status: 201 });
    }

    if (action === "add_checklist") {
      const { taskId, description, sortOrder } = body;
      if (!taskId || !description?.trim()) {
        return NextResponse.json({ error: "Task and checklist text are required." }, { status: 400 });
      }
      const item = await db.taskChecklist.create({
        data: {
          taskId,
          description: description.trim(),
          completed: false,
          sortOrder: Number(sortOrder) || 0,
        },
      });
      return NextResponse.json({ item }, { status: 201 });
    }

    if (action === "create_template") {
      const { name, items } = body;
      if (!name?.trim()) {
        return NextResponse.json({ error: "Template name is required." }, { status: 400 });
      }
      const parsedItems = Array.isArray(items)
        ? items.map((s) => String(s).trim()).filter(Boolean)
        : String(items || "")
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean);
      const template = await db.checklistTemplate.create({
        data: {
          name: name.trim(),
          itemsJson: JSON.stringify(parsedItems),
        },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "tasks",
        entityId: template.id,
        description: `Created checklist template "${template.name}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ template }, { status: 201 });
    }

    if (action === "apply_template") {
      const { taskId, templateId } = body;
      if (!taskId || !templateId) {
        return NextResponse.json({ error: "Task and template are required." }, { status: 400 });
      }
      const template = await db.checklistTemplate.findUnique({ where: { id: templateId } });
      if (!template) return NextResponse.json({ error: "Template not found." }, { status: 404 });

      let items: string[] = [];
      try {
        items = JSON.parse(template.itemsJson);
      } catch {
        items = [];
      }
      const existingCount = await db.taskChecklist.count({ where: { taskId } });
      const created = await Promise.all(
        items.map((desc, idx) =>
          db.taskChecklist.create({
            data: {
              taskId,
              description: String(desc).trim(),
              completed: false,
              sortOrder: existingCount + idx,
            },
          })
        )
      );
      return NextResponse.json({ items: created }, { status: 201 });
    }

    if (action === "add_comment") {
      const { taskId, content } = body;
      if (!taskId || !content?.trim()) {
        return NextResponse.json({ error: "Task and comment text are required." }, { status: 400 });
      }
      const text = content.trim();
      const comment = await db.taskComment.create({
        data: {
          taskId,
          userId: user.id,
          content: text,
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      });

      // Notify any @mentioned staff members
      const mentionMatches = text.match(/@([a-zA-Z0-9._-]+)/g);
      if (mentionMatches && mentionMatches.length > 0) {
        const staff = await db.user.findMany({
          where: { active: true, id: { not: user.id } },
          select: { id: true, name: true, email: true },
        });
        const task = await db.task.findUnique({ where: { id: taskId }, select: { title: true } });
        const notified = new Set<string>();
        for (const raw of mentionMatches) {
          const handle = raw.slice(1).toLowerCase();
          const match = staff.find(
            (s) =>
              s.name.toLowerCase().replace(/\s+/g, "").includes(handle) ||
              s.name.toLowerCase().split(/\s+/)[0] === handle ||
              s.email.toLowerCase().startsWith(handle)
          );
          if (match && !notified.has(match.id)) {
            notified.add(match.id);
            await db.notification.create({
              data: {
                userId: match.id,
                title: `${user.name} mentioned you`,
                message: `On task "${task?.title || "Task"}": ${text.slice(0, 120)}`,
                link: "/tasks",
              },
            });
          }
        }
      }

      return NextResponse.json({ comment }, { status: 201 });
    }

    if (action === "add_follower") {
      const { taskId, userId } = body;
      if (!taskId || !userId) {
        return NextResponse.json({ error: "Task and user are required." }, { status: 400 });
      }
      const follower = await db.taskFollower.upsert({
        where: { taskId_userId: { taskId, userId } },
        update: {},
        create: { taskId, userId },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      return NextResponse.json({ follower }, { status: 201 });
    }

    if (action === "start_timer") {
      const { taskId, note } = body;
      if (!taskId) return NextResponse.json({ error: "Task is required." }, { status: 400 });
      const sheet = await db.timesheet.create({
        data: {
          taskId,
          userId: user.id,
          startTime: new Date(),
          note: note?.trim() || null,
        },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              billable: true,
              hourlyRate: true,
              project: { select: { id: true, name: true } },
            },
          },
          user: { select: { id: true, name: true, email: true } },
        },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "tasks",
        entityId: sheet.id,
        description: `Started timer on "${sheet.task.title}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ timesheet: sheet }, { status: 201 });
    }

    if (action === "log_time") {
      const { taskId, userId, startTime, endTime, durationMinutes, note } = body;
      if (!taskId) return NextResponse.json({ error: "Task is required." }, { status: 400 });
      const start = startTime ? new Date(startTime) : new Date();
      let end: Date | null = null;
      if (endTime) {
        end = new Date(endTime);
      } else if (durationMinutes && Number(durationMinutes) > 0) {
        end = new Date(start.getTime() + Number(durationMinutes) * 60 * 1000);
      } else {
        return NextResponse.json({ error: "Provide an end time or duration in minutes." }, { status: 400 });
      }
      if (end.getTime() <= start.getTime()) {
        return NextResponse.json({ error: "End time must be after start time." }, { status: 400 });
      }
      const sheet = await db.timesheet.create({
        data: {
          taskId,
          userId: userId || user.id,
          startTime: start,
          endTime: end,
          note: note?.trim() || null,
        },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              billable: true,
              hourlyRate: true,
              project: { select: { id: true, name: true } },
            },
          },
          user: { select: { id: true, name: true, email: true } },
        },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "tasks",
        entityId: sheet.id,
        description: `Logged manual time on "${sheet.task.title}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ timesheet: sheet }, { status: 201 });
    }

    // Default: create task
    const {
      title,
      description,
      status,
      priority,
      billable,
      hourlyRate,
      isPublic,
      tags,
      relationType,
      relationId,
      projectId,
      milestoneId,
      assignedToId,
      startDate,
      dueDate,
      followerIds,
    } = body;

    if (!title?.trim()) {
      return NextResponse.json({ error: "Task title is required." }, { status: 400 });
    }

    const task = await db.task.create({
      data: {
        title: title.trim(),
        description: description?.trim() || null,
        status: status || "Not Started",
        priority: priority || "Medium",
        billable: Boolean(billable),
        hourlyRate: Number(hourlyRate) || 0,
        isPublic: Boolean(isPublic),
        tags: tags?.trim() || null,
        relationType: relationType || (projectId ? "project" : null),
        relationId: relationId || projectId || null,
        projectId: projectId || null,
        milestoneId: milestoneId || null,
        assignedToId: assignedToId || null,
        startDate: startDate ? new Date(startDate) : null,
        dueDate: dueDate ? new Date(dueDate) : null,
        followers:
          Array.isArray(followerIds) && followerIds.length > 0
            ? { create: followerIds.map((uid: string) => ({ userId: uid })) }
            : undefined,
      },
      include: TASK_INCLUDE,
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "tasks",
      entityId: task.id,
      description: `Created task "${task.title}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tasks error:", err);
    return NextResponse.json({ error: "Failed to process task request." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "update_task";
  const ip = getClientIp(req);

  try {
    if (action === "bulk_update") {
      const { ids, status, priority, assignedToId, deleteSelected } = body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return NextResponse.json({ error: "No tasks selected." }, { status: 400 });
      }
      if (deleteSelected) {
        await db.task.deleteMany({ where: { id: { in: ids } } });
        await logActivity({
          userId: user.id,
          userEmail: user.email,
          action: "delete",
          module: "tasks",
          description: `Bulk deleted ${ids.length} tasks`,
          ipAddress: ip,
        });
        return NextResponse.json({ ok: true, count: ids.length });
      }
      const data: Record<string, unknown> = {};
      if (status) data.status = status;
      if (priority) data.priority = priority;
      if (assignedToId !== undefined) data.assignedToId = assignedToId || null;
      await db.task.updateMany({ where: { id: { in: ids } }, data });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "update",
        module: "tasks",
        description: `Bulk updated ${ids.length} tasks`,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true, count: ids.length });
    }

    if (action === "toggle_checklist") {
      const { id, completed, description } = body;
      if (!id) return NextResponse.json({ error: "Checklist id is required." }, { status: 400 });
      const data: Record<string, unknown> = {};
      if (completed !== undefined) data.completed = Boolean(completed);
      if (description !== undefined) data.description = String(description).trim();
      const item = await db.taskChecklist.update({ where: { id }, data });
      return NextResponse.json({ item });
    }

    if (action === "stop_timer") {
      const { id } = body;
      if (!id) return NextResponse.json({ error: "Timesheet id is required." }, { status: 400 });
      const timesheet = await db.timesheet.update({
        where: { id },
        data: { endTime: new Date() },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              billable: true,
              hourlyRate: true,
              project: { select: { id: true, name: true } },
            },
          },
          user: { select: { id: true, name: true, email: true } },
        },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "update",
        module: "tasks",
        entityId: timesheet.id,
        description: `Stopped timer on "${timesheet.task.title}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ timesheet });
    }

    const { id } = body;
    if (!id) return NextResponse.json({ error: "Task id is required." }, { status: 400 });

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = String(body.title).trim();
    if (body.description !== undefined) data.description = body.description ? String(body.description).trim() : null;
    if (body.status !== undefined) data.status = body.status;
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.billable !== undefined) data.billable = Boolean(body.billable);
    if (body.hourlyRate !== undefined) data.hourlyRate = Number(body.hourlyRate) || 0;
    if (body.isPublic !== undefined) data.isPublic = Boolean(body.isPublic);
    if (body.tags !== undefined) data.tags = body.tags ? String(body.tags).trim() : null;
    if (body.relationType !== undefined) data.relationType = body.relationType || null;
    if (body.relationId !== undefined) data.relationId = body.relationId || null;
    if (body.projectId !== undefined) data.projectId = body.projectId || null;
    if (body.milestoneId !== undefined) data.milestoneId = body.milestoneId || null;
    if (body.assignedToId !== undefined) data.assignedToId = body.assignedToId || null;
    if (body.startDate !== undefined) data.startDate = body.startDate ? new Date(body.startDate) : null;
    if (body.dueDate !== undefined) data.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;

    const task = await db.task.update({
      where: { id },
      data,
      include: TASK_INCLUDE,
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "update",
      module: "tasks",
      entityId: task.id,
      description: `Updated task "${task.title}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ task });
  } catch (err) {
    console.error("PATCH /api/tasks error:", err);
    return NextResponse.json({ error: "Failed to update task." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id") || "";
  let type = searchParams.get("type") || "task";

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
    if (type === "checklist") {
      await db.taskChecklist.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "comment") {
      await db.taskComment.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "follower") {
      await db.taskFollower.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "template") {
      await db.checklistTemplate.delete({ where: { id } });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "delete",
        module: "tasks",
        entityId: id,
        description: "Deleted checklist template",
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true });
    }
    if (type === "timesheet") {
      await db.timesheet.delete({ where: { id } });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "delete",
        module: "tasks",
        entityId: id,
        description: "Deleted timesheet entry",
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true });
    }

    const task = await db.task.delete({ where: { id } });
    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "delete",
      module: "tasks",
      entityId: id,
      description: `Deleted task "${task.title}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/tasks error:", err);
    return NextResponse.json({ error: "Failed to delete record." }, { status: 500 });
  }
}
