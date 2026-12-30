import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const groupId = searchParams.get("groupId");
  const search = searchParams.get("search")?.trim();
  const activeParam = searchParams.get("active");

  const where: Prisma.CustomerWhereInput = {};
  if (groupId && groupId !== "all") where.groupId = groupId;
  if (activeParam === "true") where.active = true;
  if (activeParam === "false") where.active = false;
  if (search) {
    where.OR = [
      { company: { contains: search } },
      { phone: { contains: search } },
      { vatNumber: { contains: search } },
      { tags: { contains: search } },
      {
        contacts: {
          some: {
            OR: [
              { firstName: { contains: search } },
              { lastName: { contains: search } },
              { email: { contains: search } },
            ],
          },
        },
      },
    ];
  }

  const [customers, groups] = await Promise.all([
    db.customer.findMany({
      where,
      include: {
        group: true,
        contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] },
        _count: {
          select: {
            invoices: true,
            projects: true,
            contracts: true,
            tickets: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.customerGroup.findMany({
      include: { _count: { select: { customers: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({ customers, groups });
}

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();

    if (body.entity === "group") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Group name is required." }, { status: 400 });
      }
      const group = await db.customerGroup.create({
        data: { name, description: body.description || null },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "customers",
        entityId: group.id,
        description: `Created customer group: ${group.name}`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ group }, { status: 201 });
    }

    if (body.entity === "contact") {
      const customerId = String(body.customerId || "");
      const firstName = String(body.firstName || "").trim();
      const lastName = String(body.lastName || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      if (!customerId || !firstName || !email) {
        return NextResponse.json(
          { error: "Customer, first name, and email are required." },
          { status: 400 }
        );
      }
      const existing = await db.contact.findUnique({ where: { email } });
      if (existing) {
        return NextResponse.json(
          { error: `Contact email "${email}" is already in use.` },
          { status: 409 }
        );
      }
      const gdprConsent = Boolean(body.gdprConsent);
      const contact = await db.contact.create({
        data: {
          customerId,
          firstName,
          lastName: lastName || "—",
          email,
          phone: body.phone || null,
          title: body.title || null,
          isPrimary: Boolean(body.isPrimary),
          active: body.active !== undefined ? Boolean(body.active) : true,
          gdprConsent,
          gdprDate: gdprConsent ? new Date() : null,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "customers",
        entityId: contact.id,
        description: `Added contact: ${contact.firstName} ${contact.lastName} (${contact.email})`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ contact }, { status: 201 });
    }

    // Create Customer
    const company = String(body.company || "").trim();
    if (!company) {
      return NextResponse.json({ error: "Company name is required." }, { status: 400 });
    }

    const contactEmail = body.contactEmail
      ? String(body.contactEmail).trim().toLowerCase()
      : null;
    if (contactEmail) {
      const clash = await db.contact.findUnique({ where: { email: contactEmail } });
      if (clash) {
        return NextResponse.json(
          { error: `Primary contact email "${contactEmail}" is already in use.` },
          { status: 409 }
        );
      }
    }

    const customer = await db.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          company,
          vatNumber: body.vatNumber || null,
          phone: body.phone || null,
          website: body.website || null,
          currency: body.currency || "INR",
          active: body.active !== undefined ? Boolean(body.active) : true,
          groupId: body.groupId || null,
          billingStreet: body.billingStreet || null,
          billingCity: body.billingCity || null,
          billingState: body.billingState || null,
          billingZip: body.billingZip || null,
          billingCountry: body.billingCountry || "India",
          shippingStreet: body.shippingStreet || null,
          shippingCity: body.shippingCity || null,
          shippingState: body.shippingState || null,
          shippingZip: body.shippingZip || null,
          shippingCountry: body.shippingCountry || "India",
          tags: body.tags || null,
        },
      });

      if (contactEmail && body.contactFirstName) {
        const gdpr = Boolean(body.contactGdprConsent);
        await tx.contact.create({
          data: {
            customerId: created.id,
            firstName: String(body.contactFirstName).trim(),
            lastName: String(body.contactLastName || "—").trim(),
            email: contactEmail,
            phone: body.contactPhone || body.phone || null,
            title: body.contactTitle || null,
            isPrimary: true,
            gdprConsent: gdpr,
            gdprDate: gdpr ? new Date() : null,
          },
        });
      }

      return tx.customer.findUnique({
        where: { id: created.id },
        include: { group: true, contacts: true },
      });
    });

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "customers",
      entityId: customer?.id ?? null,
      description: `Created customer: ${company}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ customer }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Duplicate unique value (email or group name)." }, { status: 409 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create record" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }

    if (body.entity === "group") {
      const group = await db.customerGroup.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
          ...(body.description !== undefined ? { description: body.description || null } : {}),
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "customers",
        entityId: group.id,
        description: `Updated customer group: ${group.name}`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ group });
    }

    if (body.entity === "contact") {
      const email =
        body.email !== undefined ? String(body.email).trim().toLowerCase() : undefined;
      if (email) {
        const clash = await db.contact.findFirst({ where: { email, NOT: { id } } });
        if (clash) {
          return NextResponse.json(
            { error: `Contact email "${email}" is already in use.` },
            { status: 409 }
          );
        }
      }
      const data: Prisma.ContactUncheckedUpdateInput = {};
      if (body.firstName !== undefined) data.firstName = String(body.firstName).trim();
      if (body.lastName !== undefined) data.lastName = String(body.lastName).trim();
      if (email !== undefined) data.email = email;
      if (body.phone !== undefined) data.phone = body.phone || null;
      if (body.title !== undefined) data.title = body.title || null;
      if (body.isPrimary !== undefined) data.isPrimary = Boolean(body.isPrimary);
      if (body.active !== undefined) data.active = Boolean(body.active);
      if (body.gdprConsent !== undefined) {
        data.gdprConsent = Boolean(body.gdprConsent);
        data.gdprDate = body.gdprConsent ? new Date() : null;
      }

      const contact = await db.contact.update({ where: { id }, data });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "customers",
        entityId: contact.id,
        description: `Updated contact: ${contact.firstName} ${contact.lastName}`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ contact });
    }

    // Update Customer
    const data: Prisma.CustomerUncheckedUpdateInput = {};
    if (body.company !== undefined) data.company = String(body.company).trim();
    if (body.vatNumber !== undefined) data.vatNumber = body.vatNumber || null;
    if (body.phone !== undefined) data.phone = body.phone || null;
    if (body.website !== undefined) data.website = body.website || null;
    if (body.currency !== undefined) data.currency = body.currency || "INR";
    if (body.active !== undefined) data.active = Boolean(body.active);
    if (body.groupId !== undefined) data.groupId = body.groupId || null;
    if (body.billingStreet !== undefined) data.billingStreet = body.billingStreet || null;
    if (body.billingCity !== undefined) data.billingCity = body.billingCity || null;
    if (body.billingState !== undefined) data.billingState = body.billingState || null;
    if (body.billingZip !== undefined) data.billingZip = body.billingZip || null;
    if (body.billingCountry !== undefined) data.billingCountry = body.billingCountry || "India";
    if (body.shippingStreet !== undefined) data.shippingStreet = body.shippingStreet || null;
    if (body.shippingCity !== undefined) data.shippingCity = body.shippingCity || null;
    if (body.shippingState !== undefined) data.shippingState = body.shippingState || null;
    if (body.shippingZip !== undefined) data.shippingZip = body.shippingZip || null;
    if (body.shippingCountry !== undefined) data.shippingCountry = body.shippingCountry || "India";
    if (body.tags !== undefined) data.tags = body.tags || null;

    const customer = await db.customer.update({
      where: { id },
      data,
      include: { group: true, contacts: true },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "customers",
      entityId: customer.id,
      description: `Updated customer: ${customer.company}`,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ customer });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update record" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(req.url);
    const entity = searchParams.get("entity") || "customer";
    let id = searchParams.get("id");
    if (!id) {
      try {
        const body = await req.json();
        id = body.id || null;
      } catch {
        // empty
      }
    }
    if (!id) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }

    if (entity === "group") {
      await db.customerGroup.delete({ where: { id } });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "delete",
        module: "customers",
        entityId: id,
        description: "Deleted customer group",
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true });
    }

    if (entity === "contact") {
      const c = await db.contact.delete({ where: { id } });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "delete",
        module: "customers",
        entityId: id,
        description: `Deleted contact: ${c.firstName} ${c.lastName}`,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true });
    }

    const c = await db.customer.delete({ where: { id } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "customers",
      entityId: id,
      description: `Deleted customer: ${c.company}`,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete record" },
      { status: 400 }
    );
  }
}
