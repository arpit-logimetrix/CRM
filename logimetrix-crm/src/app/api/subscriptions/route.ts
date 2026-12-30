import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const status = (searchParams.get("status") || "").trim();
  const interval = (searchParams.get("interval") || "").trim();

  try {
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (interval) where.interval = interval;

    const [rows, customers] = await Promise.all([
      db.subscription.findMany({
        where,
        include: { customer: { select: { id: true, company: true } } },
        orderBy: { createdAt: "desc" },
      }),
      db.customer.findMany({
        select: { id: true, company: true, currency: true },
        orderBy: { company: "asc" },
      }),
    ]);

    const data = q
      ? rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.planName.toLowerCase().includes(q) ||
            (r.customer?.company ?? "").toLowerCase().includes(q) ||
            (r.description ?? "").toLowerCase().includes(q)
        )
      : rows;

    let monthlyRecurring = 0;
    let activeCount = 0;
    for (const r of rows) {
      if (r.status === "Active") {
        activeCount += 1;
        if (r.interval === "weekly") monthlyRecurring += r.amount * 4.33;
        else if (r.interval === "monthly") monthlyRecurring += r.amount;
        else if (r.interval === "quarterly") monthlyRecurring += r.amount / 3;
        else if (r.interval === "yearly") monthlyRecurring += r.amount / 12;
      }
    }

    return NextResponse.json({
      data,
      customers,
      summary: {
        totalCount: rows.length,
        activeCount,
        mrr: Math.round(monthlyRecurring * 100) / 100,
      },
    });
  } catch (err) {
    console.error("GET /api/subscriptions error:", err);
    return NextResponse.json({ error: "Failed to load subscriptions." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const planName = String(body.planName || "").trim();
    if (!name || !planName) {
      return NextResponse.json({ error: "Subscription name and plan name are required." }, { status: 400 });
    }

    const created = await db.subscription.create({
      data: {
        name,
        customerId: body.customerId || null,
        planName,
        amount: Math.max(0, Number(body.amount) || 0),
        currency: String(body.currency || "INR"),
        interval: String(body.interval || "monthly"),
        status: String(body.status || "Active"),
        nextBilling: body.nextBilling ? new Date(body.nextBilling) : null,
        description: body.description ? String(body.description) : null,
      },
      include: { customer: { select: { id: true, company: true } } },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "subscriptions",
      entityId: created.id,
      description: `Created subscription ${created.name} (${created.planName})`,
      ipAddress: ip,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/subscriptions error:", err);
    return NextResponse.json({ error: "Failed to create subscription." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Subscription id is required." }, { status: 400 });
    }

    const updated = await db.subscription.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() : undefined,
        customerId: body.customerId !== undefined ? (body.customerId || null) : undefined,
        planName: body.planName !== undefined ? String(body.planName).trim() : undefined,
        amount: body.amount !== undefined ? Math.max(0, Number(body.amount) || 0) : undefined,
        currency: body.currency !== undefined ? String(body.currency) : undefined,
        interval: body.interval !== undefined ? String(body.interval) : undefined,
        status: body.status !== undefined ? String(body.status) : undefined,
        nextBilling: body.nextBilling !== undefined ? (body.nextBilling ? new Date(body.nextBilling) : null) : undefined,
        description: body.description !== undefined ? (body.description ? String(body.description) : null) : undefined,
      },
      include: { customer: { select: { id: true, company: true } } },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "subscriptions",
      entityId: updated.id,
      description: `Updated subscription ${updated.name} (${updated.status})`,
      ipAddress: ip,
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error("PATCH /api/subscriptions error:", err);
    return NextResponse.json({ error: "Failed to update subscription." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Subscription id is required." }, { status: 400 });
  }

  try {
    await db.subscription.delete({ where: { id } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "subscriptions",
      entityId: id,
      description: `Deleted subscription ${id}`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/subscriptions error:", err);
    return NextResponse.json({ error: "Failed to delete subscription." }, { status: 500 });
  }
}
