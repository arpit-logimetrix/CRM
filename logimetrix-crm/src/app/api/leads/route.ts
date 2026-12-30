import crypto from "crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const statusId = searchParams.get("statusId");
  const sourceId = searchParams.get("sourceId");
  const assignedToId = searchParams.get("assignedToId");
  const search = searchParams.get("search")?.trim();
  const includeLost = searchParams.get("includeLost") === "true";
  const includeJunk = searchParams.get("includeJunk") === "true";

  const where: Prisma.LeadWhereInput = {};
  if (statusId && statusId !== "all") where.statusId = statusId;
  if (sourceId && sourceId !== "all") where.sourceId = sourceId;
  if (assignedToId && assignedToId !== "all") where.assignedToId = assignedToId;
  if (!includeLost) where.isLost = false;
  if (!includeJunk) where.isJunk = false;
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { company: { contains: search } },
      { email: { contains: search } },
      { phone: { contains: search } },
      { title: { contains: search } },
      { tags: { contains: search } },
    ];
  }

  const [leads, statuses, sources, staff, forms] = await Promise.all([
    db.lead.findMany({
      where,
      include: {
        status: true,
        source: true,
        assignedTo: { select: { id: true, name: true, email: true } },
        convertedCustomer: { select: { id: true, company: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    db.leadStatus.findMany({ orderBy: { sortOrder: "asc" } }),
    db.leadSource.findMany({ orderBy: { name: "asc" } }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    db.webToLeadForm.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  return NextResponse.json({ leads, statuses, sources, staff, forms });
}

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();

    if (body.action === "createForm") {
      const name = String(body.name || "").trim() || "Website Inquiry Form";
      const token = crypto.randomBytes(12).toString("hex");
      const form = await db.webToLeadForm.create({
        data: {
          name,
          token,
          submitText: String(body.submitText || "Submit"),
          successMsg: String(body.successMsg || "Thank you! We will contact you shortly."),
          active: true,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "leads",
        entityId: form.id,
        description: `Created Web-to-Lead form: ${form.name}`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ form }, { status: 201 });
    }

    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Lead name is required." }, { status: 400 });
    }

    const email = body.email ? String(body.email).trim().toLowerCase() : null;
    if (email) {
      const existing = await db.lead.findUnique({ where: { email } });
      if (existing) {
        return NextResponse.json(
          { error: `A lead with email "${email}" already exists.` },
          { status: 409 }
        );
      }
    }

    let statusId = body.statusId || null;
    if (!statusId) {
      const defaultStatus = await db.leadStatus.findFirst({
        where: { isDefault: true },
        orderBy: { sortOrder: "asc" },
      });
      statusId = defaultStatus?.id ?? null;
    }

    const gdprConsent = Boolean(body.gdprConsent);
    const baselineScore =
      body.aiScore !== undefined && body.aiScore !== null
        ? Number(body.aiScore)
        : Math.min(
            90,
            50 +
              (body.company ? 10 : 0) +
              (body.phone ? 10 : 0) +
              (Number(body.value) > 0 ? 10 : 0)
          );
    const lead = await db.lead.create({
      data: {
        name,
        title: body.title || null,
        company: body.company || null,
        email,
        phone: body.phone || null,
        website: body.website || null,
        address: body.address || null,
        city: body.city || null,
        state: body.state || null,
        country: body.country || "India",
        value: Number(body.value) || 0,
        description: body.description || null,
        tags: body.tags || null,
        statusId,
        sourceId: body.sourceId || null,
        assignedToId: body.assignedToId || null,
        isPublic: Boolean(body.isPublic),
        aiScore: baselineScore,
        gdprConsent,
        gdprDate: gdprConsent ? new Date() : null,
      },
      include: {
        status: true,
        source: true,
        assignedTo: { select: { id: true, name: true, email: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "leads",
      entityId: lead.id,
      description: `Created lead: ${lead.name}${lead.company ? ` (${lead.company})` : ""}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ lead }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Email address must be unique." }, { status: 409 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create lead" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();

    // ── Convert Lead -> Customer + primary Contact atomically ──
    if (body.action === "convert") {
      const leadId = String(body.id || "");
      if (!leadId) {
        return NextResponse.json({ error: "Lead id is required." }, { status: 400 });
      }
      const lead = await db.lead.findUnique({ where: { id: leadId } });
      if (!lead) {
        return NextResponse.json({ error: "Lead not found." }, { status: 404 });
      }
      if (lead.convertedCustomerId) {
        return NextResponse.json(
          { error: "This lead has already been converted." },
          { status: 409 }
        );
      }

      const nameParts = lead.name.trim().split(/\s+/);
      const firstName = nameParts[0] || "Contact";
      const lastName = nameParts.slice(1).join(" ") || "—";
      const companyName = String(body.company || lead.company || lead.name).trim();
      const contactEmail =
        (body.email ? String(body.email).trim().toLowerCase() : null) ||
        lead.email ||
        `${lead.id}@noemail.local`;

      const customerStatus = await db.leadStatus.findFirst({
        where: { name: { in: ["Customer", "Won", "Converted"] } },
      });

      const result = await db.$transaction(async (tx) => {
        const customer = await tx.customer.create({
          data: {
            company: companyName,
            phone: lead.phone || null,
            website: lead.website || null,
            billingStreet: lead.address || null,
            billingCity: lead.city || null,
            billingState: lead.state || null,
            billingCountry: lead.country || "India",
            tags: lead.tags || null,
            currency: "INR",
            active: true,
          },
        });

        const existingContact = await tx.contact.findUnique({
          where: { email: contactEmail },
        });
        let contact = existingContact;
        if (!existingContact) {
          contact = await tx.contact.create({
            data: {
              customerId: customer.id,
              firstName,
              lastName,
              email: contactEmail,
              phone: lead.phone || null,
              title: lead.title || null,
              isPrimary: true,
              active: true,
              gdprConsent: lead.gdprConsent,
              gdprDate: lead.gdprDate,
            },
          });
        }

        const updatedLead = await tx.lead.update({
          where: { id: lead.id },
          data: {
            convertedCustomerId: customer.id,
            convertedAt: new Date(),
            isLost: false,
            isJunk: false,
            ...(customerStatus ? { statusId: customerStatus.id } : {}),
          },
          include: {
            status: true,
            source: true,
            assignedTo: { select: { id: true, name: true, email: true } },
            convertedCustomer: { select: { id: true, company: true } },
          },
        });

        return { customer, contact, lead: updatedLead };
      });

      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "leads",
        entityId: lead.id,
        description: `Converted lead "${lead.name}" to customer "${result.customer.company}"`,
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({ ok: true, ...result });
    }

    // ── Bulk Actions ──
    if (body.action === "bulk") {
      const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No leads selected." }, { status: 400 });
      }
      if (body.delete) {
        await db.lead.deleteMany({ where: { id: { in: ids } } });
        await logActivity({
          userId: auth.user.id,
          userEmail: auth.user.email,
          action: "delete",
          module: "leads",
          description: `Bulk deleted ${ids.length} lead(s)`,
          ipAddress: getClientIp(req),
        });
        return NextResponse.json({ ok: true, count: ids.length });
      }

      const data: Prisma.LeadUncheckedUpdateManyInput = {};
      if (body.statusId !== undefined) data.statusId = body.statusId || null;
      if (body.assignedToId !== undefined) data.assignedToId = body.assignedToId || null;
      if (body.isLost !== undefined) data.isLost = Boolean(body.isLost);
      if (body.isJunk !== undefined) data.isJunk = Boolean(body.isJunk);

      await db.lead.updateMany({ where: { id: { in: ids } }, data });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "leads",
        description: `Bulk updated ${ids.length} lead(s)`,
        ipAddress: getClientIp(req),
        metadata: data,
      });
      return NextResponse.json({ ok: true, count: ids.length });
    }

    // ── Single Lead Update ──
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "Lead id is required." }, { status: 400 });
    }

    const email =
      body.email !== undefined
        ? body.email
          ? String(body.email).trim().toLowerCase()
          : null
        : undefined;
    if (email) {
      const clash = await db.lead.findFirst({ where: { email, NOT: { id } } });
      if (clash) {
        return NextResponse.json(
          { error: `Another lead already uses email "${email}".` },
          { status: 409 }
        );
      }
    }

    const data: Prisma.LeadUncheckedUpdateInput = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.title !== undefined) data.title = body.title || null;
    if (body.company !== undefined) data.company = body.company || null;
    if (email !== undefined) data.email = email;
    if (body.phone !== undefined) data.phone = body.phone || null;
    if (body.website !== undefined) data.website = body.website || null;
    if (body.address !== undefined) data.address = body.address || null;
    if (body.city !== undefined) data.city = body.city || null;
    if (body.state !== undefined) data.state = body.state || null;
    if (body.country !== undefined) data.country = body.country || "India";
    if (body.value !== undefined) data.value = Number(body.value) || 0;
    if (body.description !== undefined) data.description = body.description || null;
    if (body.tags !== undefined) data.tags = body.tags || null;
    if (body.statusId !== undefined) data.statusId = body.statusId || null;
    if (body.sourceId !== undefined) data.sourceId = body.sourceId || null;
    if (body.assignedToId !== undefined) data.assignedToId = body.assignedToId || null;
    if (body.isLost !== undefined) data.isLost = Boolean(body.isLost);
    if (body.isJunk !== undefined) data.isJunk = Boolean(body.isJunk);
    if (body.isPublic !== undefined) data.isPublic = Boolean(body.isPublic);
    if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
    if (body.aiScore !== undefined) data.aiScore = body.aiScore === null ? null : Number(body.aiScore);
    if (body.aiSummary !== undefined) data.aiSummary = body.aiSummary || null;
    if (body.gdprConsent !== undefined) {
      data.gdprConsent = Boolean(body.gdprConsent);
      data.gdprDate = body.gdprConsent ? new Date() : null;
    }

    const lead = await db.lead.update({
      where: { id },
      data,
      include: {
        status: true,
        source: true,
        assignedTo: { select: { id: true, name: true, email: true } },
        convertedCustomer: { select: { id: true, company: true } },
      },
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "leads",
      entityId: lead.id,
      description: `Updated lead: ${lead.name}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ lead });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Email address must be unique." }, { status: 409 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update lead" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");
    let formId = searchParams.get("formId");
    if (!id && !formId) {
      try {
        const body = await req.json();
        id = body.id || null;
        formId = body.formId || null;
      } catch {
        // empty body
      }
    }

    if (formId) {
      await db.webToLeadForm.delete({ where: { id: formId } });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "delete",
        module: "leads",
        entityId: formId,
        description: "Deleted Web-to-Lead form",
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true });
    }

    if (!id) {
      return NextResponse.json({ error: "Lead id is required." }, { status: 400 });
    }

    const existing = await db.lead.delete({ where: { id } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "leads",
      entityId: id,
      description: `Deleted lead: ${existing.name}`,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete lead" },
      { status: 400 }
    );
  }
}
