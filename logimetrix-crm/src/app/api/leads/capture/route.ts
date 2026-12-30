import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logActivity, getClientIp } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      token?: string;
      name?: string;
      email?: string;
      phone?: string;
      company?: string;
      description?: string;
      gdprConsent?: boolean;
    };

    const token = String(body.token || "").trim();
    if (!token) {
      return NextResponse.json({ error: "Missing form token." }, { status: 400 });
    }

    const form = await db.webToLeadForm.findUnique({ where: { token } });
    if (!form || !form.active) {
      return NextResponse.json({ error: "Invalid or inactive form token." }, { status: 403 });
    }

    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Name is required." }, { status: 400 });
    }

    const email = body.email ? String(body.email).trim().toLowerCase() : null;
    if (email) {
      const existing = await db.lead.findUnique({ where: { email } });
      if (existing) {
        return NextResponse.json(
          { error: "A lead with this email already exists." },
          { status: 409 }
        );
      }
    }

    const [defaultStatus, webSource] = await Promise.all([
      db.leadStatus.findFirst({ where: { isDefault: true }, orderBy: { sortOrder: "asc" } }),
      db.leadSource.findFirst({
        where: { name: { in: ["Website", "Web Form", "Web", "Organic"] } },
      }),
    ]);

    const gdprConsent = Boolean(body.gdprConsent);
    const lead = await db.lead.create({
      data: {
        name,
        email,
        phone: body.phone ? String(body.phone).trim() : null,
        company: body.company ? String(body.company).trim() : null,
        description: body.description ? String(body.description).trim() : null,
        statusId: defaultStatus?.id ?? null,
        sourceId: webSource?.id ?? null,
        isPublic: true,
        gdprConsent,
        gdprDate: gdprConsent ? new Date() : null,
      },
    });

    await logActivity({
      action: "create",
      module: "leads",
      entityId: lead.id,
      description: `Captured Web-to-Lead submission via "${form.name}": ${lead.name}`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      { ok: true, message: form.successMsg, leadId: lead.id },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to capture lead" },
      { status: 400 }
    );
  }
}
