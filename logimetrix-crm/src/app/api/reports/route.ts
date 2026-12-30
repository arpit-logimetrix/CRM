import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

function parseDateRange(searchParams: URLSearchParams) {
  const fromStr = searchParams.get("from");
  const toStr = searchParams.get("to");
  let from: Date | undefined;
  let to: Date | undefined;
  if (fromStr) {
    const d = new Date(`${fromStr}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) from = d;
  }
  if (toStr) {
    const d = new Date(`${toStr}T23:59:59.999Z`);
    if (!Number.isNaN(d.getTime())) to = d;
  }
  return from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined;
}

function monthKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "sales";
  const dateRange = parseDateRange(searchParams);

  if (type === "sales") {
    const invoices = await db.invoice.findMany({
      where: dateRange ? { issueDate: dateRange } : undefined,
      include: { customer: { select: { company: true } } },
      orderBy: { issueDate: "desc" },
    });

    const totalBilled = invoices.reduce((s, i) => s + i.total, 0);
    const totalPaid = invoices.reduce((s, i) => s + i.amountPaid, 0);
    const totalPending = Math.max(0, totalBilled - totalPaid);
    const overdueCount = invoices.filter((i) => i.status === "Overdue").length;

    const byStatusMap = new Map<string, { status: string; count: number; total: number }>();
    const byMonthMap = new Map<string, { month: string; billed: number; paid: number }>();

    for (const inv of invoices) {
      const st = byStatusMap.get(inv.status) ?? { status: inv.status, count: 0, total: 0 };
      st.count += 1;
      st.total += inv.total;
      byStatusMap.set(inv.status, st);

      const mk = monthKey(inv.issueDate);
      const mo = byMonthMap.get(mk) ?? { month: mk, billed: 0, paid: 0 };
      mo.billed += inv.total;
      mo.paid += inv.amountPaid;
      byMonthMap.set(mk, mo);
    }

    return NextResponse.json({
      type: "sales",
      summary: {
        count: invoices.length,
        totalBilled,
        totalPaid,
        totalPending,
        overdueCount,
      },
      byStatus: Array.from(byStatusMap.values()),
      monthly: Array.from(byMonthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      rows: invoices.map((i) => ({
        id: i.id,
        number: i.number,
        customer: i.customer?.company ?? "—",
        status: i.status,
        issueDate: i.issueDate.toISOString(),
        dueDate: i.dueDate?.toISOString() ?? null,
        total: i.total,
        amountPaid: i.amountPaid,
        balance: Math.max(0, i.total - i.amountPaid),
        currency: i.currency,
      })),
    });
  }

  if (type === "expenses") {
    const expenses = await db.expense.findMany({
      where: dateRange ? { expenseDate: dateRange } : undefined,
      include: {
        category: { select: { name: true } },
        customer: { select: { company: true } },
      },
      orderBy: { expenseDate: "desc" },
    });

    const totalAmount = expenses.reduce((s, e) => s + e.amount, 0);
    const billableTotal = expenses.filter((e) => e.billable).reduce((s, e) => s + e.amount, 0);

    const byCatMap = new Map<string, { category: string; count: number; total: number }>();
    const byMonthMap = new Map<string, { month: string; amount: number }>();

    for (const exp of expenses) {
      const cat = exp.category?.name ?? "Uncategorized";
      const c = byCatMap.get(cat) ?? { category: cat, count: 0, total: 0 };
      c.count += 1;
      c.total += exp.amount;
      byCatMap.set(cat, c);

      const mk = monthKey(exp.expenseDate);
      const mo = byMonthMap.get(mk) ?? { month: mk, amount: 0 };
      mo.amount += exp.amount;
      byMonthMap.set(mk, mo);
    }

    return NextResponse.json({
      type: "expenses",
      summary: {
        count: expenses.length,
        totalAmount,
        billableTotal,
        nonBillableTotal: Math.max(0, totalAmount - billableTotal),
      },
      byCategory: Array.from(byCatMap.values()).sort((a, b) => b.total - a.total),
      monthly: Array.from(byMonthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      rows: expenses.map((e) => ({
        id: e.id,
        name: e.name,
        category: e.category?.name ?? "Uncategorized",
        customer: e.customer?.company ?? "—",
        expenseDate: e.expenseDate.toISOString(),
        paymentMode: e.paymentMode ?? "—",
        billable: e.billable,
        amount: e.amount,
        currency: e.currency,
      })),
    });
  }

  if (type === "expenses_vs_income") {
    const [payments, invoices, expenses] = await Promise.all([
      db.payment.findMany({
        where: dateRange ? { paidAt: dateRange } : undefined,
        select: { amount: true, paidAt: true },
      }),
      db.invoice.findMany({
        where: dateRange ? { issueDate: dateRange } : undefined,
        select: { total: true, issueDate: true },
      }),
      db.expense.findMany({
        where: dateRange ? { expenseDate: dateRange } : undefined,
        select: { amount: true, expenseDate: true },
      }),
    ]);

    const monthlyMap = new Map<string, { month: string; income: number; billed: number; expenses: number; net: number }>();
    const ensure = (mk: string) => {
      let row = monthlyMap.get(mk);
      if (!row) {
        row = { month: mk, income: 0, billed: 0, expenses: 0, net: 0 };
        monthlyMap.set(mk, row);
      }
      return row;
    };

    for (const p of payments) ensure(monthKey(p.paidAt)).income += p.amount;
    for (const i of invoices) ensure(monthKey(i.issueDate)).billed += i.total;
    for (const e of expenses) ensure(monthKey(e.expenseDate)).expenses += e.amount;

    const monthly = Array.from(monthlyMap.values())
      .map((r) => ({ ...r, net: r.income - r.expenses }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const totalIncome = payments.reduce((s, p) => s + p.amount, 0);
    const totalBilled = invoices.reduce((s, i) => s + i.total, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = totalIncome - totalExpenses;
    const marginPct = totalIncome > 0 ? Math.round((netProfit / totalIncome) * 1000) / 10 : 0;

    return NextResponse.json({
      type: "expenses_vs_income",
      summary: { totalIncome, totalBilled, totalExpenses, netProfit, marginPct },
      monthly,
      rows: monthly,
    });
  }

  if (type === "leads") {
    const leads = await db.lead.findMany({
      where: dateRange ? { createdAt: dateRange } : undefined,
      include: {
        status: { select: { name: true, color: true } },
        source: { select: { name: true } },
        assignedTo: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const convertedCount = leads.filter((l) => Boolean(l.convertedCustomerId || l.convertedAt)).length;
    const totalValue = leads.reduce((s, l) => s + l.value, 0);
    const conversionRate = leads.length > 0 ? Math.round((convertedCount / leads.length) * 1000) / 10 : 0;

    const byStatusMap = new Map<string, { name: string; count: number; value: number }>();
    const bySourceMap = new Map<string, { name: string; count: number; value: number }>();

    for (const l of leads) {
      const sName = l.status?.name ?? "Unassigned";
      const st = byStatusMap.get(sName) ?? { name: sName, count: 0, value: 0 };
      st.count += 1;
      st.value += l.value;
      byStatusMap.set(sName, st);

      const srcName = l.source?.name ?? "Unknown";
      const sr = bySourceMap.get(srcName) ?? { name: srcName, count: 0, value: 0 };
      sr.count += 1;
      sr.value += l.value;
      bySourceMap.set(srcName, sr);
    }

    return NextResponse.json({
      type: "leads",
      summary: {
        totalLeads: leads.length,
        convertedCount,
        conversionRate,
        totalValue,
      },
      byStatus: Array.from(byStatusMap.values()).sort((a, b) => b.count - a.count),
      bySource: Array.from(bySourceMap.values()).sort((a, b) => b.count - a.count),
      rows: leads.map((l) => ({
        id: l.id,
        name: l.name,
        company: l.company ?? "—",
        status: l.status?.name ?? "—",
        source: l.source?.name ?? "—",
        assignedTo: l.assignedTo?.name ?? "—",
        value: l.value,
        converted: Boolean(l.convertedCustomerId || l.convertedAt),
        createdAt: l.createdAt.toISOString(),
      })),
    });
  }

  if (type === "timesheets") {
    const timesheets = await db.timesheet.findMany({
      where: dateRange ? { startTime: dateRange } : undefined,
      include: {
        user: { select: { name: true } },
        task: {
          select: {
            title: true,
            billable: true,
            hourlyRate: true,
            project: { select: { name: true } },
          },
        },
      },
      orderBy: { startTime: "desc" },
    });

    const now = Date.now();
    let totalHours = 0;
    let billableHours = 0;
    let billableAmount = 0;

    const byStaffMap = new Map<string, { name: string; hours: number; billableHours: number }>();
    const byProjectMap = new Map<string, { name: string; hours: number }>();

    const rows = timesheets.map((ts) => {
      const endMs = ts.endTime ? ts.endTime.getTime() : now;
      const hours = Math.max(0, (endMs - ts.startTime.getTime()) / 3600000);
      const roundedHours = Math.round(hours * 100) / 100;
      const isBillable = Boolean(ts.task?.billable);
      const rate = ts.task?.hourlyRate ?? 0;

      totalHours += hours;
      if (isBillable) {
        billableHours += hours;
        billableAmount += hours * rate;
      }

      const staffName = ts.user?.name ?? "Unknown";
      const st = byStaffMap.get(staffName) ?? { name: staffName, hours: 0, billableHours: 0 };
      st.hours += hours;
      if (isBillable) st.billableHours += hours;
      byStaffMap.set(staffName, st);

      const projName = ts.task?.project?.name ?? "General Tasks";
      const pr = byProjectMap.get(projName) ?? { name: projName, hours: 0 };
      pr.hours += hours;
      byProjectMap.set(projName, pr);

      return {
        id: ts.id,
        staff: staffName,
        task: ts.task?.title ?? "—",
        project: projName,
        startTime: ts.startTime.toISOString(),
        endTime: ts.endTime?.toISOString() ?? null,
        hours: roundedHours,
        billable: isBillable,
        amount: isBillable ? Math.round(hours * rate * 100) / 100 : 0,
        note: ts.note ?? "",
      };
    });

    return NextResponse.json({
      type: "timesheets",
      summary: {
        entries: rows.length,
        totalHours: Math.round(totalHours * 100) / 100,
        billableHours: Math.round(billableHours * 100) / 100,
        billableAmount: Math.round(billableAmount * 100) / 100,
      },
      byStaff: Array.from(byStaffMap.values())
        .map((s) => ({
          name: s.name,
          hours: Math.round(s.hours * 100) / 100,
          billableHours: Math.round(s.billableHours * 100) / 100,
        }))
        .sort((a, b) => b.hours - a.hours),
      byProject: Array.from(byProjectMap.values())
        .map((p) => ({ name: p.name, hours: Math.round(p.hours * 100) / 100 }))
        .sort((a, b) => b.hours - a.hours),
      rows,
    });
  }

  if (type === "kb") {
    const articles = await db.kBArticle.findMany({
      where: dateRange ? { createdAt: dateRange } : undefined,
      orderBy: { views: "desc" },
    });

    const totalViews = articles.reduce((s, a) => s + a.views, 0);
    const totalHelpful = articles.reduce((s, a) => s + a.helpful, 0);
    const totalNotHelpful = articles.reduce((s, a) => s + a.notHelpful, 0);
    const publishedCount = articles.filter((a) => a.published).length;

    const byCatMap = new Map<string, { category: string; count: number; views: number }>();
    for (const a of articles) {
      const c = byCatMap.get(a.category) ?? { category: a.category, count: 0, views: 0 };
      c.count += 1;
      c.views += a.views;
      byCatMap.set(a.category, c);
    }

    return NextResponse.json({
      type: "kb",
      summary: {
        totalArticles: articles.length,
        publishedCount,
        totalViews,
        totalHelpful,
        totalNotHelpful,
      },
      byCategory: Array.from(byCatMap.values()).sort((a, b) => b.views - a.views),
      rows: articles.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        published: a.published,
        views: a.views,
        helpful: a.helpful,
        notHelpful: a.notHelpful,
        updatedAt: a.updatedAt.toISOString(),
      })),
    });
  }

  return NextResponse.json({ error: "Invalid report type." }, { status: 400 });
}
