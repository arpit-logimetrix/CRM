import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function checkExpiringSoon(endDate: Date | null, status: string, isTemplate: boolean): boolean {
  if (!endDate || isTemplate) return false;
  if (["Expired", "Cancelled", "Draft"].includes(status)) return false;
  const now = Date.now();
  const diff = endDate.getTime() - now;
  return diff >= 0 && diff <= SEVEN_DAYS_MS;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const status = (searchParams.get("status") || "").trim();
  const typeId = (searchParams.get("typeId") || "").trim();
  const isTemplateParam = searchParams.get("isTemplate");
  const expiringSoonParam = searchParams.get("expiringSoon");

  try {
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (typeId) where.typeId = typeId;
    if (isTemplateParam === "true") where.isTemplate = true;
    if (isTemplateParam === "false") where.isTemplate = false;

    const [rows, types, customers] = await Promise.all([
      db.contract.findMany({
        where,
        include: {
          customer: { select: { id: true, company: true } },
          type: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.contractType.findMany({
        include: { _count: { select: { contracts: true } } },
        orderBy: { name: "asc" },
      }),
      db.customer.findMany({ select: { id: true, company: true, currency: true }, orderBy: { company: "asc" } }),
    ]);

    const enriched = rows.map((r) => {
      const expiringSoon = checkExpiringSoon(r.endDate, r.status, r.isTemplate);
      return { ...r, expiringSoon };
    });

    let filtered = enriched;
    if (expiringSoonParam === "true") {
      filtered = filtered.filter((r) => r.expiringSoon);
    }
    if (q) {
      filtered = filtered.filter(
        (r) =>
          r.subject.toLowerCase().includes(q) ||
          (r.customer?.company ?? "").toLowerCase().includes(q) ||
          (r.type?.name ?? "").toLowerCase().includes(q) ||
          (r.content ?? "").toLowerCase().includes(q)
      );
    }

    const allContracts = await db.contract.findMany({
      select: { value: true, status: true, isTemplate: true, endDate: true },
    });
    const summary = {
      total: allContracts.filter((c) => !c.isTemplate).length,
      active: allContracts.filter((c) => !c.isTemplate && (c.status === "Active" || c.status === "Signed")).length,
      expiringSoon: allContracts.filter((c) => checkExpiringSoon(c.endDate, c.status, c.isTemplate)).length,
      templates: allContracts.filter((c) => c.isTemplate).length,
      totalValue: allContracts
        .filter((c) => !c.isTemplate && c.status !== "Cancelled")
        .reduce((acc, c) => acc + (Number(c.value) || 0), 0),
    };

    return NextResponse.json({
      data: filtered,
      types,
      customers,
      summary,
    });
  } catch (err) {
    console.error("GET /api/contracts error:", err);
    return NextResponse.json({ error: "Failed to load contracts." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();

    if (body.entity === "type") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Contract type name is required." }, { status: 400 });
      }
      const existing = await db.contractType.findUnique({ where: { name } });
      if (existing) {
        return NextResponse.json({ error: `Contract type "${name}" already exists.` }, { status: 409 });
      }
      const created = await db.contractType.create({ data: { name } });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "contracts",
        entityId: created.id,
        description: `Created contract type ${created.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    const subject = String(body.subject || "").trim();
    if (!subject) {
      return NextResponse.json({ error: "Contract subject is required." }, { status: 400 });
    }

    const created = await db.contract.create({
      data: {
        subject,
        customerId: body.customerId || null,
        typeId: body.typeId || null,
        value: Math.max(0, Number(body.value) || 0),
        currency: String(body.currency || "INR"),
        startDate: body.startDate ? new Date(body.startDate) : new Date(),
        endDate: body.endDate ? new Date(body.endDate) : null,
        content: body.content ? String(body.content) : null,
        status: String(body.status || (body.isTemplate ? "Draft" : "Active")),
        isTemplate: Boolean(body.isTemplate),
      },
      include: {
        customer: { select: { id: true, company: true } },
        type: { select: { id: true, name: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "contracts",
      entityId: created.id,
      description: `Created contract ${created.subject}${created.isTemplate ? " (template)" : ""}`,
      ipAddress: ip,
    });
    return NextResponse.json({
      data: { ...created, expiringSoon: checkExpiringSoon(created.endDate, created.status, created.isTemplate) },
    }, { status: 201 });
  } catch (err) {
    console.error("POST /api/contracts error:", err);
    return NextResponse.json({ error: "Failed to create contract." }, { status: 500 });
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

    if (body.entity === "type") {
      const updated = await db.contractType.update({
        where: { id },
        data: { name: String(body.name || "").trim() },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "contracts",
        entityId: updated.id,
        description: `Updated contract type ${updated.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    const updated = await db.contract.update({
      where: { id },
      data: {
        subject: body.subject !== undefined ? String(body.subject).trim() : undefined,
        customerId: body.customerId !== undefined ? (body.customerId || null) : undefined,
        typeId: body.typeId !== undefined ? (body.typeId || null) : undefined,
        value: body.value !== undefined ? Math.max(0, Number(body.value) || 0) : undefined,
        currency: body.currency !== undefined ? String(body.currency) : undefined,
        startDate: body.startDate !== undefined ? new Date(body.startDate) : undefined,
        endDate: body.endDate !== undefined ? (body.endDate ? new Date(body.endDate) : null) : undefined,
        content: body.content !== undefined ? (body.content ? String(body.content) : null) : undefined,
        status: body.status !== undefined ? String(body.status) : undefined,
        isTemplate: body.isTemplate !== undefined ? Boolean(body.isTemplate) : undefined,
      },
      include: {
        customer: { select: { id: true, company: true } },
        type: { select: { id: true, name: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "contracts",
      entityId: updated.id,
      description: `Updated contract ${updated.subject} (${updated.status})`,
      ipAddress: ip,
    });
    return NextResponse.json({
      data: { ...updated, expiringSoon: checkExpiringSoon(updated.endDate, updated.status, updated.isTemplate) },
    });
  } catch (err) {
    console.error("PATCH /api/contracts error:", err);
    return NextResponse.json({ error: "Failed to update contract." }, { status: 500 });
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
    if (entity === "type") {
      await db.contractType.delete({ where: { id } });
    } else {
      await db.contract.delete({ where: { id } });
    }
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "contracts",
      entityId: id,
      description: `Deleted contract ${entity === "type" ? "type " : ""}${id}`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/contracts error:", err);
    return NextResponse.json({ error: "Failed to delete contract." }, { status: 500 });
  }
}
