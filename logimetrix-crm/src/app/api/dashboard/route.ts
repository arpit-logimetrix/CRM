import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

function getIstGreeting(): string {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getPeriodStart(period: string): Date {
  const now = new Date();
  if (period === "last_30_days") {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  if (period === "this_quarter") {
    const q = Math.floor(now.getMonth() / 3);
    return new Date(now.getFullYear(), q * 3, 1);
  }
  if (period === "this_year") {
    return new Date(now.getFullYear(), 0, 1);
  }
  // default: this_month
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const user = auth.user;

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "this_month";
  const periodStart = getPeriodStart(period);
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const fourteenDaysAgo = new Date(startOfToday.getTime() - 13 * 24 * 60 * 60 * 1000);

  const [
    dbUser,
    invoices,
    estimates,
    proposals,
    payments,
    leads,
    leadStatuses,
    projects,
    tasks,
    tickets,
    ticketDepartments,
    ticketStatuses,
    contracts,
    todos,
    reminders,
    announcements,
    latestActivity,
    events,
    latestCron,
    staffUsers,
  ] = await Promise.all([
    db.user.findUnique({ where: { id: user.id }, select: { dashboardPrefs: true } }),
    db.invoice.findMany({
      include: { customer: { select: { id: true, company: true } } },
    }),
    db.estimate.findMany({ select: { id: true, status: true, total: true } }),
    db.proposal.findMany({ select: { id: true, status: true, total: true } }),
    db.payment.findMany({
      where: { paidAt: { gte: fourteenDaysAgo } },
      select: { amount: true, paidAt: true },
    }),
    db.lead.findMany({
      include: {
        status: true,
        source: true,
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.leadStatus.findMany({ orderBy: { sortOrder: "asc" } }),
    db.project.findMany({
      include: {
        customer: { select: { id: true, company: true } },
        members: { select: { userId: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.task.findMany({
      include: {
        project: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    }),
    db.ticket.findMany({
      include: {
        status: true,
        department: true,
        priority: true,
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.ticketDepartment.findMany({ orderBy: { name: "asc" } }),
    db.ticketStatus.findMany({ orderBy: { name: "asc" } }),
    db.contract.findMany({
      include: {
        customer: { select: { id: true, company: true } },
        type: { select: { name: true } },
      },
      orderBy: { endDate: "asc" },
    }),
    db.todoItem.findMany({
      where: { userId: user.id },
      orderBy: [{ finished: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    db.reminder.findMany({
      where: {
        OR: [{ userId: user.id }, { userId: null }],
        remindAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
      },
      orderBy: { remindAt: "asc" },
      take: 10,
    }),
    db.announcement.findMany({
      where: { showToStaff: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    db.activityLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { user: { select: { name: true } } },
    }),
    db.calendarEvent.findMany({
      where: {
        startAt: { gte: startOfToday, lte: in14Days },
      },
      orderBy: { startAt: "asc" },
      take: 8,
    }),
    db.cronJobLog.findFirst({ orderBy: { ranAt: "desc" } }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, jobTitle: true },
      orderBy: { name: "asc" },
    }),
  ]);

  let dashboardPrefs: { order?: string[]; hidden?: string[] } = { order: [], hidden: [] };
  if (dbUser?.dashboardPrefs) {
    try {
      dashboardPrefs = JSON.parse(dbUser.dashboardPrefs);
    } catch {
      dashboardPrefs = { order: [], hidden: [] };
    }
  }

  // ── KPIs ──
  const totalInvoices = invoices.length;
  const awaitingInvoices = invoices.filter((i) =>
    ["Unpaid", "Partially Paid", "Overdue"].includes(i.status)
  );
  const awaitingAmount = awaitingInvoices.reduce(
    (s, i) => s + Math.max(0, i.total - i.amountPaid),
    0
  );

  const totalLeads = leads.length;
  const convertedLeads = leads.filter((l) => Boolean(l.convertedCustomerId || l.convertedAt));

  const totalProjects = projects.length;
  const projectsInProgress = projects.filter((p) => p.status === "In Progress");

  const totalTasks = tasks.length;
  const tasksNotFinished = tasks.filter((t) => t.status !== "Complete");

  // ── Finance Overview ──
  const groupStatus = (rows: { status: string; total: number }[]) => {
    const map = new Map<string, { status: string; count: number; total: number }>();
    for (const r of rows) {
      const cur = map.get(r.status) ?? { status: r.status, count: 0, total: 0 };
      cur.count += 1;
      cur.total += r.total || 0;
      map.set(r.status, cur);
    }
    return Array.from(map.values()).map((x) => ({
      ...x,
      pct: pct(x.count, rows.length),
    }));
  };

  const outstandingTotal = invoices
    .filter((i) => ["Unpaid", "Partially Paid"].includes(i.status))
    .reduce((s, i) => s + Math.max(0, i.total - i.amountPaid), 0);
  const pastDueTotal = invoices
    .filter(
      (i) =>
        i.status === "Overdue" ||
        (i.status !== "Paid" && i.status !== "Draft" && i.dueDate && i.dueDate < now)
    )
    .reduce((s, i) => s + Math.max(0, i.total - i.amountPaid), 0);
  const paidTotal = invoices.reduce((s, i) => s + (i.amountPaid || (i.status === "Paid" ? i.total : 0)), 0);

  // ── Weekly Payment Records comparison (7 buckets: 6 days ago -> today vs previous 7 days) ──
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const weeklyPayments: { day: string; date: string; thisWeek: number; lastWeek: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const dThis = new Date(startOfToday.getTime() - i * 24 * 60 * 60 * 1000);
    const dThisEnd = new Date(dThis.getTime() + 24 * 60 * 60 * 1000);
    const dLast = new Date(dThis.getTime() - 7 * 24 * 60 * 60 * 1000);
    const dLastEnd = new Date(dLast.getTime() + 24 * 60 * 60 * 1000);

    const thisSum = payments
      .filter((p) => p.paidAt >= dThis && p.paidAt < dThisEnd)
      .reduce((s, p) => s + p.amount, 0);
    const lastSum = payments
      .filter((p) => p.paidAt >= dLast && p.paidAt < dLastEnd)
      .reduce((s, p) => s + p.amount, 0);

    weeklyPayments.push({
      day: dayNames[dThis.getDay()],
      date: dThis.toISOString().slice(5, 10),
      thisWeek: Math.round(thisSum),
      lastWeek: Math.round(lastSum),
    });
  }

  // ── Leads Overview by status ──
  const leadsOverview = leadStatuses.map((st) => {
    const matched = leads.filter((l) => l.statusId === st.id && !l.isLost && !l.isJunk);
    return {
      name: st.name,
      color: st.color,
      count: matched.length,
      value: matched.reduce((s, l) => s + (l.value || 0), 0),
    };
  });
  const lostCount = leads.filter((l) => l.isLost).length;
  const junkCount = leads.filter((l) => l.isJunk).length;
  if (lostCount > 0) leadsOverview.push({ name: "Lost", color: "#DC2626", count: lostCount, value: 0 });
  if (junkCount > 0) leadsOverview.push({ name: "Junk", color: "#A3A3A3", count: junkCount, value: 0 });

  // ── Projects by status ──
  const projMap = new Map<string, number>();
  for (const p of projects) {
    projMap.set(p.status, (projMap.get(p.status) ?? 0) + 1);
  }
  const projectsByStatus = Array.from(projMap.entries()).map(([name, count]) => ({ name, count }));

  // ── Tickets by department & status ──
  const ticketsByDepartment = ticketDepartments.map((d) => ({
    name: d.name,
    count: tickets.filter((t) => t.departmentId === d.id).length,
  }));
  const ticketsByStatus = ticketStatuses.map((s) => ({
    name: s.name,
    color: s.color,
    count: tickets.filter((t) => t.statusId === s.id).length,
  }));

  // ── Contracts expiring within 7 days ──
  const contractsExpiring = contracts
    .filter(
      (c) =>
        ["Active", "Signed"].includes(c.status) &&
        c.endDate &&
        c.endDate >= startOfToday &&
        c.endDate <= in7Days
    )
    .map((c) => ({
      id: c.id,
      subject: c.subject,
      customer: c.customer?.company ?? "—",
      value: c.value,
      endDate: c.endDate,
      daysLeft: Math.max(
        0,
        Math.ceil(((c.endDate?.getTime() ?? now.getTime()) - now.getTime()) / (24 * 60 * 60 * 1000))
      ),
    }));

  // ── User activity tabs ──
  const myTasks = tasks
    .filter((t) => t.assignedToId === user.id && t.status !== "Complete")
    .slice(0, 15)
    .map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      project: t.project?.name ?? null,
      dueDate: t.dueDate,
    }));

  const myProjects = projects
    .filter((p) => user.isAdmin || p.members.some((m) => m.userId === user.id))
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      progress: p.progress,
      customer: p.customer?.company ?? null,
      deadline: p.deadline,
    }));

  const myTickets = tickets
    .filter((t) =>
      user.isAdmin
        ? (t.status?.name ?? "").toLowerCase() !== "closed"
        : t.assignedToId === user.id && (t.status?.name ?? "").toLowerCase() !== "closed"
    )
    .slice(0, 10)
    .map((t) => ({
      id: t.id,
      number: t.number,
      subject: t.subject,
      status: t.status?.name ?? "Open",
      priority: t.priority?.name ?? "Normal",
      department: t.department?.name ?? null,
    }));

  // ── Cron health (>48h check) ──
  const hoursSinceCron = latestCron
    ? Math.round((now.getTime() - latestCron.ranAt.getTime()) / (1000 * 60 * 60))
    : null;
  const cronHealthy =
    latestCron !== null &&
    latestCron.status === "success" &&
    hoursSinceCron !== null &&
    hoursSinceCron <= 48;

  // ── Team workload & Won by team ──
  const teamWorkload = staffUsers.map((u) => {
    const openLeads = leads.filter(
      (l) => l.assignedToId === u.id && !l.isLost && !l.isJunk && !l.convertedCustomerId
    ).length;
    const openTasks = tasks.filter((t) => t.assignedToId === u.id && t.status !== "Complete").length;
    const openTickets = tickets.filter(
      (t) => t.assignedToId === u.id && (t.status?.name ?? "").toLowerCase() !== "closed"
    ).length;
    const wonValue = leads
      .filter(
        (l) =>
          l.assignedToId === u.id &&
          (l.convertedCustomerId || l.convertedAt) &&
          (l.convertedAt ?? l.updatedAt) >= periodStart
      )
      .reduce((s, l) => s + (l.value || 0), 0);
    return {
      id: u.id,
      name: u.name,
      jobTitle: u.jobTitle,
      openLeads,
      openTasks,
      openTickets,
      wonValue,
      totalLoad: openLeads + openTasks + openTickets,
    };
  });

  const periodWonLeads = leads.filter(
    (l) =>
      (l.convertedCustomerId || l.convertedAt) &&
      (l.convertedAt ?? l.updatedAt) >= periodStart
  );
  const periodPaidInvoices = invoices.filter(
    (i) => i.status === "Paid" && i.updatedAt >= periodStart
  );
  const wonFromLeads = periodWonLeads.reduce((s, l) => s + (l.value || 0), 0);
  const wonFromInvoices = periodPaidInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const totalWon = wonFromLeads > 0 ? wonFromLeads : wonFromInvoices;

  const wonByTeam = {
    period,
    totalWon,
    dealCount: periodWonLeads.length || periodPaidInvoices.length,
    topReps: [...teamWorkload]
      .sort((a, b) => b.wonValue - a.wonValue)
      .slice(0, 5),
    recentWins: periodWonLeads.slice(0, 4).map((l) => ({
      id: l.id,
      name: l.company || l.name,
      value: l.value,
      owner: l.assignedTo?.name ?? "Unassigned",
      date: l.convertedAt ?? l.updatedAt,
    })),
  };

  // ── Home Brief items (Team vs For you) ──
  const teamBrief: { id: string; kind: string; title: string; detail: string; href: string; tone: string }[] = [];
  const unassignedLeads = leads.filter((l) => !l.assignedToId && !l.isLost && !l.isJunk && !l.convertedCustomerId);
  if (unassignedLeads.length > 0) {
    teamBrief.push({
      id: "unassigned-leads",
      kind: "Lead",
      title: `${unassignedLeads.length} unassigned lead${unassignedLeads.length > 1 ? "s" : ""}`,
      detail: unassignedLeads.slice(0, 2).map((l) => l.name).join(", "),
      href: "/leads",
      tone: "blue",
    });
  }
  const overdueInvoices = invoices.filter(
    (i) =>
      i.status === "Overdue" ||
      (i.status !== "Paid" && i.status !== "Draft" && i.dueDate && i.dueDate < now)
  );
  if (overdueInvoices.length > 0) {
    teamBrief.push({
      id: "overdue-invoices",
      kind: "Invoice",
      title: `${overdueInvoices.length} overdue invoice${overdueInvoices.length > 1 ? "s" : ""}`,
      detail: overdueInvoices.slice(0, 2).map((i) => i.number).join(", "),
      href: "/sales?tab=invoices",
      tone: "red",
    });
  }
  for (const c of contractsExpiring.slice(0, 2)) {
    teamBrief.push({
      id: `contract-${c.id}`,
      kind: "Contract",
      title: `${c.subject} expires in ${c.daysLeft}d`,
      detail: c.customer,
      href: "/contracts",
      tone: "amber",
    });
  }
  const urgentTickets = tickets.filter(
    (t) =>
      (t.priority?.name ?? "").toLowerCase() === "urgent" &&
      (t.status?.name ?? "").toLowerCase() !== "closed"
  );
  if (urgentTickets.length > 0) {
    teamBrief.push({
      id: "urgent-tickets",
      kind: "Ticket",
      title: `${urgentTickets.length} urgent ticket${urgentTickets.length > 1 ? "s" : ""} open`,
      detail: urgentTickets.slice(0, 2).map((t) => `${t.number} ${t.subject}`).join(" · "),
      href: "/tickets",
      tone: "red",
    });
  }

  const forYouBrief: { id: string; kind: string; title: string; detail: string; href: string; tone: string }[] = [];
  const myOverdueTasks = tasks.filter(
    (t) => t.assignedToId === user.id && t.status !== "Complete" && t.dueDate && t.dueDate < now
  );
  if (myOverdueTasks.length > 0) {
    forYouBrief.push({
      id: "my-overdue-tasks",
      kind: "Task",
      title: `${myOverdueTasks.length} overdue task${myOverdueTasks.length > 1 ? "s" : ""}`,
      detail: myOverdueTasks[0].title,
      href: "/tasks",
      tone: "red",
    });
  }
  const myActiveLeads = leads.filter(
    (l) => l.assignedToId === user.id && !l.isLost && !l.isJunk && !l.convertedCustomerId
  );
  if (myActiveLeads.length > 0) {
    forYouBrief.push({
      id: "my-active-leads",
      kind: "Lead",
      title: `${myActiveLeads.length} active lead${myActiveLeads.length > 1 ? "s" : ""} assigned to you`,
      detail: myActiveLeads.slice(0, 2).map((l) => l.company || l.name).join(", "),
      href: "/leads",
      tone: "blue",
    });
  }
  const myOpenReminders = reminders.filter((r) => r.userId === user.id && !r.notified);
  for (const r of myOpenReminders.slice(0, 2)) {
    forYouBrief.push({
      id: `rem-${r.id}`,
      kind: "Reminder",
      title: r.description,
      detail: r.entityType,
      href: "/dashboard",
      tone: "amber",
    });
  }

  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      roleName: user.roleName,
      isAdmin: user.isAdmin,
      dashboardPrefs,
    },
    greeting: getIstGreeting(),
    kpis: {
      invoicesAwaitingPayment: {
        count: awaitingInvoices.length,
        total: totalInvoices,
        amount: awaitingAmount,
        pct: pct(awaitingInvoices.length, totalInvoices),
      },
      convertedLeads: {
        count: convertedLeads.length,
        total: totalLeads,
        amount: convertedLeads.reduce((s, l) => s + (l.value || 0), 0),
        pct: pct(convertedLeads.length, totalLeads),
      },
      projectsInProgress: {
        count: projectsInProgress.length,
        total: totalProjects,
        pct: pct(projectsInProgress.length, totalProjects),
      },
      tasksNotFinished: {
        count: tasksNotFinished.length,
        total: totalTasks,
        pct: pct(tasksNotFinished.length, totalTasks),
      },
    },
    finance: {
      invoices: groupStatus(invoices),
      estimates: groupStatus(estimates),
      proposals: groupStatus(proposals),
      outstandingTotal,
      pastDueTotal,
      paidTotal,
    },
    weeklyPayments,
    leadsOverview,
    projectsByStatus,
    ticketsByDepartment,
    ticketsByStatus,
    contractsExpiring,
    activityTabs: {
      myTasks,
      myProjects,
      myReminders: reminders.map((r) => ({
        id: r.id,
        description: r.description,
        entityType: r.entityType,
        remindAt: r.remindAt,
        notified: r.notified,
      })),
      tickets: myTickets,
      announcements: announcements.map((a) => ({
        id: a.id,
        name: a.name,
        message: a.message,
        createdAt: a.createdAt,
      })),
      latestActivity: latestActivity.map((a) => ({
        id: a.id,
        action: a.action,
        module: a.module,
        description: a.description,
        userName: a.user?.name ?? a.userEmail ?? "System",
        createdAt: a.createdAt,
      })),
    },
    todos,
    events,
    cronHealth: {
      healthy: cronHealthy,
      lastRunAt: latestCron?.ranAt ?? null,
      hoursSince: hoursSinceCron,
      status: latestCron?.status ?? "never",
      message: cronHealthy
        ? `Cron job healthy (last ran ${hoursSinceCron}h ago)`
        : latestCron
          ? `Cron job has not succeeded in ${hoursSinceCron}h (threshold: 48h).`
          : "No cron job execution recorded yet.",
    },
    homeBrief: {
      team: teamBrief,
      forYou: forYouBrief,
    },
    teamWorkload,
    wonByTeam,
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      order?: string[];
      hidden?: string[];
    };
    const prefs = {
      order: Array.isArray(body.order) ? body.order : [],
      hidden: Array.isArray(body.hidden) ? body.hidden : [],
    };
    await db.user.update({
      where: { id: auth.user.id },
      data: { dashboardPrefs: JSON.stringify(prefs) },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "dashboard",
      entityId: auth.user.id,
      description: "Updated dashboard widget preferences",
      ipAddress: getClientIp(req),
      metadata: prefs,
    });
    return NextResponse.json({ ok: true, dashboardPrefs: prefs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save preferences" },
      { status: 400 }
    );
  }
}
