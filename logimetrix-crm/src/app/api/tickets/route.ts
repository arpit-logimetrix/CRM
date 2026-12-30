import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

const TICKET_INCLUDE = {
  customer: { select: { id: true, company: true } },
  department: true,
  status: true,
  priority: true,
  service: true,
  assignedTo: { select: { id: true, name: true, email: true } },
  replies: { orderBy: { createdAt: "asc" as const } },
};

async function nextTicketNumber(): Promise<string> {
  const count = await db.ticket.count();
  return `TKT-${String(count + 1001).padStart(4, "0")}`;
}

export async function GET(req: Request) {
  const { error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const statusId = searchParams.get("statusId") || "";
  const priorityId = searchParams.get("priorityId") || "";
  const departmentId = searchParams.get("departmentId") || "";
  const serviceId = searchParams.get("serviceId") || "";
  const assignedToId = searchParams.get("assignedToId") || "";
  const q = (searchParams.get("q") || "").trim();

  const where: Record<string, unknown> = {};
  if (statusId && statusId !== "all") where.statusId = statusId;
  if (priorityId && priorityId !== "all") where.priorityId = priorityId;
  if (departmentId && departmentId !== "all") where.departmentId = departmentId;
  if (serviceId && serviceId !== "all") where.serviceId = serviceId;
  if (assignedToId && assignedToId !== "all") where.assignedToId = assignedToId;
  if (q) {
    where.OR = [
      { number: { contains: q } },
      { subject: { contains: q } },
      { message: { contains: q } },
      { requester: { contains: q } },
      { requesterEmail: { contains: q } },
    ];
  }

  const [
    tickets,
    allTickets,
    customers,
    staff,
    departments,
    statuses,
    priorities,
    services,
    predefinedReplies,
    spamFilters,
    pipeLogs,
  ] = await Promise.all([
    db.ticket.findMany({
      where,
      include: TICKET_INCLUDE,
      orderBy: { updatedAt: "desc" },
    }),
    db.ticket.findMany({
      include: { status: { select: { name: true } } },
    }),
    db.customer.findMany({ select: { id: true, company: true }, orderBy: { company: "asc" } }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    db.ticketDepartment.findMany({
      include: { _count: { select: { tickets: true } } },
      orderBy: { name: "asc" },
    }),
    db.ticketStatus.findMany({
      include: { _count: { select: { tickets: true } } },
      orderBy: { name: "asc" },
    }),
    db.ticketPriority.findMany({
      include: { _count: { select: { tickets: true } } },
      orderBy: { name: "asc" },
    }),
    db.ticketService.findMany({
      include: { _count: { select: { tickets: true } } },
      orderBy: { name: "asc" },
    }),
    db.predefinedReply.findMany({ orderBy: { title: "asc" } }),
    db.spamFilter.findMany({ orderBy: { createdAt: "desc" } }),
    db.ticketPipeLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  const byStatus: Record<string, number> = { total: allTickets.length };
  for (const t of allTickets) {
    const key = t.status?.name || "Unassigned";
    byStatus[key] = (byStatus[key] || 0) + 1;
  }

  return NextResponse.json({
    tickets,
    customers,
    staff,
    departments,
    statuses,
    priorities,
    services,
    predefinedReplies,
    spamFilters,
    pipeLogs,
    stats: { byStatus },
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "create_ticket";
  const ip = getClientIp(req);

  try {
    if (action === "add_reply") {
      const { ticketId, message, isStaff, authorName } = body;
      if (!ticketId || !message?.trim()) {
        return NextResponse.json({ error: "Ticket and reply message are required." }, { status: 400 });
      }
      const reply = await db.ticketReply.create({
        data: {
          ticketId,
          authorName: authorName?.trim() || user.name,
          isStaff: isStaff !== undefined ? Boolean(isStaff) : true,
          message: message.trim(),
        },
      });
      await db.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "create",
        module: "tickets",
        entityId: ticketId,
        description: `Replied to ticket`,
        ipAddress: ip,
      });
      return NextResponse.json({ reply }, { status: 201 });
    }

    if (action === "create_department") {
      if (!body.name?.trim()) return NextResponse.json({ error: "Name required." }, { status: 400 });
      const department = await db.ticketDepartment.create({
        data: { name: body.name.trim(), email: body.email?.trim() || null },
      });
      return NextResponse.json({ department }, { status: 201 });
    }

    if (action === "create_status") {
      if (!body.name?.trim()) return NextResponse.json({ error: "Name required." }, { status: 400 });
      const status = await db.ticketStatus.create({
        data: { name: body.name.trim(), color: body.color || "#525252" },
      });
      return NextResponse.json({ status }, { status: 201 });
    }

    if (action === "create_priority") {
      if (!body.name?.trim()) return NextResponse.json({ error: "Name required." }, { status: 400 });
      const priority = await db.ticketPriority.create({
        data: { name: body.name.trim(), color: body.color || "#525252" },
      });
      return NextResponse.json({ priority }, { status: 201 });
    }

    if (action === "create_service") {
      if (!body.name?.trim()) return NextResponse.json({ error: "Name required." }, { status: 400 });
      const service = await db.ticketService.create({
        data: { name: body.name.trim() },
      });
      return NextResponse.json({ service }, { status: 201 });
    }

    if (action === "create_predefined_reply") {
      if (!body.title?.trim() || !body.body?.trim()) {
        return NextResponse.json({ error: "Title and body are required." }, { status: 400 });
      }
      const predefinedReply = await db.predefinedReply.create({
        data: { title: body.title.trim(), body: body.body.trim() },
      });
      return NextResponse.json({ predefinedReply }, { status: 201 });
    }

    if (action === "create_spam_filter") {
      if (!body.type || !body.value?.trim()) {
        return NextResponse.json({ error: "Filter type and value are required." }, { status: 400 });
      }
      const spamFilter = await db.spamFilter.create({
        data: {
          type: body.type,
          value: body.value.trim(),
          active: body.active !== undefined ? Boolean(body.active) : true,
        },
      });
      return NextResponse.json({ spamFilter }, { status: 201 });
    }

    if (action === "simulate_pipe") {
      const email = String(body.email || "").trim();
      const subject = String(body.subject || "").trim();
      const message = String(body.message || "").trim();
      if (!email || !subject) {
        return NextResponse.json({ error: "Email and subject are required." }, { status: 400 });
      }

      const filters = await db.spamFilter.findMany({ where: { active: true } });
      const matched = filters.find((f) => {
        const val = f.value.toLowerCase();
        if (f.type === "sender") return email.toLowerCase().includes(val);
        if (f.type === "subject") return subject.toLowerCase().includes(val);
        if (f.type === "phrase") {
          return subject.toLowerCase().includes(val) || message.toLowerCase().includes(val);
        }
        return false;
      });

      const log = await db.ticketPipeLog.create({
        data: {
          email,
          subject,
          status: matched ? "Blocked (Spam)" : "Imported",
          message: matched
            ? `Blocked by ${matched.type} filter "${matched.value}"`
            : message || "Imported into helpdesk queue",
        },
      });

      let ticket = null;
      if (!matched) {
        const number = await nextTicketNumber();
        ticket = await db.ticket.create({
          data: {
            number,
            subject,
            message: message || subject,
            requesterEmail: email,
            requester: email.split("@")[0],
          },
          include: TICKET_INCLUDE,
        });
      }

      return NextResponse.json({ log, ticket, blocked: Boolean(matched) }, { status: 201 });
    }

    // Default: create ticket
    const {
      subject,
      message,
      customerId,
      requester,
      requesterEmail,
      departmentId,
      statusId,
      priorityId,
      serviceId,
      assignedToId,
    } = body;

    if (!subject?.trim() || !message?.trim()) {
      return NextResponse.json({ error: "Subject and message are required." }, { status: 400 });
    }

    // Check spam filters if requesterEmail is provided
    if (requesterEmail) {
      const filters = await db.spamFilter.findMany({ where: { active: true } });
      const matched = filters.find((f) => {
        const val = f.value.toLowerCase();
        if (f.type === "sender") return String(requesterEmail).toLowerCase().includes(val);
        if (f.type === "subject") return String(subject).toLowerCase().includes(val);
        if (f.type === "phrase") {
          return (
            String(subject).toLowerCase().includes(val) ||
            String(message).toLowerCase().includes(val)
          );
        }
        return false;
      });
      if (matched) {
        await db.ticketPipeLog.create({
          data: {
            email: String(requesterEmail),
            subject: String(subject),
            status: "Blocked (Spam)",
            message: `Blocked by ${matched.type} filter "${matched.value}"`,
          },
        });
        return NextResponse.json(
          { error: `Ticket blocked by spam filter (${matched.type}: ${matched.value}).` },
          { status: 400 }
        );
      }
    }

    const number = body.number?.trim() || (await nextTicketNumber());
    const ticket = await db.ticket.create({
      data: {
        number,
        subject: subject.trim(),
        message: message.trim(),
        customerId: customerId || null,
        requester: requester?.trim() || null,
        requesterEmail: requesterEmail?.trim() || null,
        departmentId: departmentId || null,
        statusId: statusId || null,
        priorityId: priorityId || null,
        serviceId: serviceId || null,
        assignedToId: assignedToId || null,
      },
      include: TICKET_INCLUDE,
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "tickets",
      entityId: ticket.id,
      description: `Created ticket ${ticket.number}: "${ticket.subject}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tickets error:", err);
    return NextResponse.json({ error: "Failed to process ticket request." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const action = body.action || "update_ticket";
  const ip = getClientIp(req);

  try {
    if (action === "update_department") {
      const department = await db.ticketDepartment.update({
        where: { id: body.id },
        data: {
          ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
          ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
        },
      });
      return NextResponse.json({ department });
    }
    if (action === "update_status") {
      const status = await db.ticketStatus.update({
        where: { id: body.id },
        data: {
          ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
          ...(body.color !== undefined ? { color: body.color } : {}),
        },
      });
      return NextResponse.json({ status });
    }
    if (action === "update_priority") {
      const priority = await db.ticketPriority.update({
        where: { id: body.id },
        data: {
          ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
          ...(body.color !== undefined ? { color: body.color } : {}),
        },
      });
      return NextResponse.json({ priority });
    }
    if (action === "update_service") {
      const service = await db.ticketService.update({
        where: { id: body.id },
        data: { name: String(body.name).trim() },
      });
      return NextResponse.json({ service });
    }
    if (action === "update_predefined_reply") {
      const predefinedReply = await db.predefinedReply.update({
        where: { id: body.id },
        data: {
          ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
          ...(body.body !== undefined ? { body: String(body.body).trim() } : {}),
        },
      });
      return NextResponse.json({ predefinedReply });
    }
    if (action === "update_spam_filter") {
      const spamFilter = await db.spamFilter.update({
        where: { id: body.id },
        data: {
          ...(body.type !== undefined ? { type: body.type } : {}),
          ...(body.value !== undefined ? { value: String(body.value).trim() } : {}),
          ...(body.active !== undefined ? { active: Boolean(body.active) } : {}),
        },
      });
      return NextResponse.json({ spamFilter });
    }

    const { id } = body;
    if (!id) return NextResponse.json({ error: "Ticket id is required." }, { status: 400 });

    const data: Record<string, unknown> = {};
    if (body.subject !== undefined) data.subject = String(body.subject).trim();
    if (body.message !== undefined) data.message = String(body.message).trim();
    if (body.customerId !== undefined) data.customerId = body.customerId || null;
    if (body.requester !== undefined) data.requester = body.requester?.trim() || null;
    if (body.requesterEmail !== undefined) data.requesterEmail = body.requesterEmail?.trim() || null;
    if (body.departmentId !== undefined) data.departmentId = body.departmentId || null;
    if (body.statusId !== undefined) data.statusId = body.statusId || null;
    if (body.priorityId !== undefined) data.priorityId = body.priorityId || null;
    if (body.serviceId !== undefined) data.serviceId = body.serviceId || null;
    if (body.assignedToId !== undefined) data.assignedToId = body.assignedToId || null;

    const ticket = await db.ticket.update({
      where: { id },
      data,
      include: TICKET_INCLUDE,
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "update",
      module: "tickets",
      entityId: ticket.id,
      description: `Updated ticket ${ticket.number}`,
      ipAddress: ip,
    });

    return NextResponse.json({ ticket });
  } catch (err) {
    console.error("PATCH /api/tickets error:", err);
    return NextResponse.json({ error: "Failed to update record." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id") || "";
  let type = searchParams.get("type") || "ticket";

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
    if (type === "reply") {
      await db.ticketReply.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "department") {
      await db.ticketDepartment.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "status") {
      await db.ticketStatus.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "priority") {
      await db.ticketPriority.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "service") {
      await db.ticketService.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "predefined_reply") {
      await db.predefinedReply.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "spam_filter") {
      await db.spamFilter.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }
    if (type === "pipe_log") {
      await db.ticketPipeLog.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    const ticket = await db.ticket.delete({ where: { id } });
    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "delete",
      module: "tickets",
      entityId: id,
      description: `Deleted ticket ${ticket.number}`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/tickets error:", err);
    return NextResponse.json({ error: "Failed to delete record." }, { status: 500 });
  }
}
