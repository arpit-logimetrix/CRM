import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  if (!q) {
    const recent = await db.recentSearch.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 6,
    });
    return NextResponse.json({ results: [], recent: recent.map((r) => r.query) });
  }

  const isTag = q.startsWith("#");
  const term = isTag ? q.slice(1) : q;

  const [leads, customers, invoices, projects, tasks, tickets, articles] = await Promise.all([
    db.lead.findMany({
      where: isTag
        ? { tags: { contains: term } }
        : { OR: [{ name: { contains: term } }, { company: { contains: term } }, { email: { contains: term } }, { tags: { contains: term } }] },
      take: 5,
      select: { id: true, name: true, company: true },
    }),
    db.customer.findMany({
      where: isTag
        ? { tags: { contains: term } }
        : { OR: [{ company: { contains: term } }, { phone: { contains: term } }, { tags: { contains: term } }] },
      take: 5,
      select: { id: true, company: true, billingCity: true },
    }),
    db.invoice.findMany({
      where: { number: { contains: term } },
      take: 5,
      select: { id: true, number: true, status: true },
    }),
    db.project.findMany({
      where: isTag
        ? { tags: { contains: term } }
        : { OR: [{ name: { contains: term } }, { tags: { contains: term } }] },
      take: 5,
      select: { id: true, name: true, status: true },
    }),
    db.task.findMany({
      where: isTag
        ? { tags: { contains: term } }
        : { OR: [{ title: { contains: term } }, { tags: { contains: term } }] },
      take: 5,
      select: { id: true, title: true, status: true },
    }),
    db.ticket.findMany({
      where: { OR: [{ number: { contains: term } }, { subject: { contains: term } }] },
      take: 5,
      select: { id: true, number: true, subject: true },
    }),
    db.kBArticle.findMany({
      where: { OR: [{ title: { contains: term } }, { content: { contains: term } }] },
      take: 4,
      select: { id: true, title: true, category: true },
    }),
  ]);

  await db.recentSearch.create({ data: { userId: user.id, query: q } }).catch(() => {});

  const results = [
    ...leads.map((x) => ({ type: "Lead", title: x.name, subtitle: x.company || "Lead", href: `/leads?q=${encodeURIComponent(x.name)}` })),
    ...customers.map((x) => ({ type: "Customer", title: x.company, subtitle: x.billingCity || "Customer", href: `/customers?q=${encodeURIComponent(x.company)}` })),
    ...invoices.map((x) => ({ type: "Invoice", title: x.number, subtitle: x.status, href: `/sales?tab=invoices` })),
    ...projects.map((x) => ({ type: "Project", title: x.name, subtitle: x.status, href: `/projects` })),
    ...tasks.map((x) => ({ type: "Task", title: x.title, subtitle: x.status, href: `/tasks` })),
    ...tickets.map((x) => ({ type: "Ticket", title: `${x.number} · ${x.subject}`, subtitle: "Support", href: `/tickets` })),
    ...articles.map((x) => ({ type: "KB Article", title: x.title, subtitle: x.category, href: `/knowledge-base` })),
  ];

  return NextResponse.json({ results });
}
