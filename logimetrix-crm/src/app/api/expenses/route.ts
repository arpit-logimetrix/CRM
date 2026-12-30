import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const categoryId = (searchParams.get("categoryId") || "").trim();
  const customerId = (searchParams.get("customerId") || "").trim();
  const billableParam = searchParams.get("billable");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  try {
    const where: Record<string, unknown> = {};
    if (categoryId) where.categoryId = categoryId;
    if (customerId) where.customerId = customerId;
    if (billableParam === "true") where.billable = true;
    if (billableParam === "false") where.billable = false;
    if (from || to) {
      where.expenseDate = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
      };
    }

    const [rows, categories, customers, paymentModes] = await Promise.all([
      db.expense.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          customer: { select: { id: true, company: true } },
          user: { select: { id: true, name: true } },
        },
        orderBy: { expenseDate: "desc" },
      }),
      db.expenseCategory.findMany({ orderBy: { name: "asc" } }),
      db.customer.findMany({ select: { id: true, company: true }, orderBy: { company: "asc" } }),
      db.paymentMode.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ]);

    const data = q
      ? rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            (r.category?.name ?? "").toLowerCase().includes(q) ||
            (r.customer?.company ?? "").toLowerCase().includes(q) ||
            (r.note ?? "").toLowerCase().includes(q)
        )
      : rows;

    let totalAmount = 0;
    let totalTax = 0;
    let billableTotal = 0;
    for (const r of data) {
      const tax = r.amount * ((r.taxRate || 0) / 100);
      totalAmount += r.amount;
      totalTax += tax;
      if (r.billable) billableTotal += r.amount + tax;
    }

    return NextResponse.json({
      data,
      categories,
      customers,
      paymentModes,
      summary: {
        count: data.length,
        totalAmount: round2(totalAmount),
        totalTax: round2(totalTax),
        grandTotal: round2(totalAmount + totalTax),
        billableTotal: round2(billableTotal),
      },
    });
  } catch (err) {
    console.error("GET /api/expenses error:", err);
    return NextResponse.json({ error: "Failed to load expenses." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();

    if (body.entity === "category") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Category name is required." }, { status: 400 });
      }
      const existing = await db.expenseCategory.findUnique({ where: { name } });
      if (existing) {
        return NextResponse.json({ error: `Category "${name}" already exists.` }, { status: 409 });
      }
      const created = await db.expenseCategory.create({
        data: {
          name,
          description: body.description ? String(body.description) : null,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "expenses",
        entityId: created.id,
        description: `Created expense category ${created.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    const name = String(body.name || "").trim();
    const amount = round2(Number(body.amount) || 0);
    if (!name || amount <= 0) {
      return NextResponse.json({ error: "Expense name and positive amount are required." }, { status: 400 });
    }

    const created = await db.expense.create({
      data: {
        name,
        amount,
        currency: String(body.currency || "INR"),
        taxRate: Math.max(0, Number(body.taxRate) || 0),
        expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
        paymentMode: body.paymentMode ? String(body.paymentMode) : "Bank Transfer",
        billable: Boolean(body.billable),
        note: body.note ? String(body.note) : null,
        receiptUrl: body.receiptUrl ? String(body.receiptUrl).trim() : null,
        categoryId: body.categoryId || null,
        customerId: body.customerId || null,
        userId: auth.user.id,
      },
      include: {
        category: { select: { id: true, name: true } },
        customer: { select: { id: true, company: true } },
        user: { select: { id: true, name: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "expenses",
      entityId: created.id,
      description: `Recorded expense ${created.name} (${created.amount})`,
      ipAddress: ip,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/expenses error:", err);
    return NextResponse.json({ error: "Failed to save expense." }, { status: 500 });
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
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }

    if (body.entity === "category") {
      const updated = await db.expenseCategory.update({
        where: { id },
        data: {
          name: body.name !== undefined ? String(body.name).trim() : undefined,
          description: body.description !== undefined ? (body.description ? String(body.description) : null) : undefined,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "expenses",
        entityId: updated.id,
        description: `Updated expense category ${updated.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    const updated = await db.expense.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() : undefined,
        amount: body.amount !== undefined ? round2(Number(body.amount) || 0) : undefined,
        currency: body.currency !== undefined ? String(body.currency) : undefined,
        taxRate: body.taxRate !== undefined ? Math.max(0, Number(body.taxRate) || 0) : undefined,
        expenseDate: body.expenseDate !== undefined ? new Date(body.expenseDate) : undefined,
        paymentMode: body.paymentMode !== undefined ? String(body.paymentMode) : undefined,
        billable: body.billable !== undefined ? Boolean(body.billable) : undefined,
        note: body.note !== undefined ? (body.note ? String(body.note) : null) : undefined,
        receiptUrl: body.receiptUrl !== undefined ? (body.receiptUrl ? String(body.receiptUrl).trim() : null) : undefined,
        categoryId: body.categoryId !== undefined ? (body.categoryId || null) : undefined,
        customerId: body.customerId !== undefined ? (body.customerId || null) : undefined,
      },
      include: {
        category: { select: { id: true, name: true } },
        customer: { select: { id: true, company: true } },
        user: { select: { id: true, name: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "expenses",
      entityId: updated.id,
      description: `Updated expense ${updated.name}`,
      ipAddress: ip,
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error("PATCH /api/expenses error:", err);
    return NextResponse.json({ error: "Failed to update expense." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const entity = searchParams.get("entity");
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Record id is required." }, { status: 400 });
  }

  try {
    if (entity === "category") {
      await db.expenseCategory.delete({ where: { id } });
    } else {
      await db.expense.delete({ where: { id } });
    }
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "expenses",
      entityId: id,
      description: `Deleted expense ${entity === "category" ? "category " : ""}${id}`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/expenses error:", err);
    return NextResponse.json({ error: "Failed to delete expense." }, { status: 500 });
  }
}
