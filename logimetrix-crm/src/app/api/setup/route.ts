import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, hashPassword, logActivity, getClientIp } from "@/lib/auth";

function maskSecret(val: string | undefined): string {
  if (!val) return "";
  if (val.length <= 6) return "••••••";
  return `${val.slice(0, 3)}••••••${val.slice(-4)}`;
}

async function requireAdmin() {
  const auth = await requireAuth();
  if (auth.error) return auth;
  if (!auth.user.isAdmin) {
    return {
      user: null,
      error: NextResponse.json({ error: "Administrator access required." }, { status: 403 }),
    };
  }
  return auth;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const section = searchParams.get("section") || "all";

  const [
    rawSettings,
    staff,
    roles,
    taxRates,
    currencies,
    paymentModes,
    customFields,
    emailTemplates,
    recentLogs,
    cronLogs,
    totalLogs,
    loginCount,
    failedLoginCount,
  ] = await Promise.all([
    section === "all" || ["general", "gdpr", "finance", "ai", "settings"].includes(section)
      ? db.setting.findMany()
      : [],
    section === "all" || section === "staff"
      ? db.user.findMany({
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            jobTitle: true,
            language: true,
            active: true,
            isAdmin: true,
            roleId: true,
            role: { select: { id: true, name: true } },
            createdAt: true,
          },
        })
      : [],
    section === "all" || section === "roles" || section === "staff"
      ? db.role.findMany({ orderBy: { name: "asc" } })
      : [],
    section === "all" || section === "finance"
      ? db.taxRate.findMany({ orderBy: { name: "asc" } })
      : [],
    section === "all" || section === "finance"
      ? db.currency.findMany({ orderBy: { code: "asc" } })
      : [],
    section === "all" || section === "finance"
      ? db.paymentMode.findMany({ orderBy: { name: "asc" } })
      : [],
    section === "all" || section === "custom_fields"
      ? db.customField.findMany({ orderBy: [{ entityType: "asc" }, { sortOrder: "asc" }] })
      : [],
    section === "all" || section === "email_templates"
      ? db.emailTemplate.findMany({ orderBy: { name: "asc" } })
      : [],
    section === "all" || section === "security"
      ? db.activityLog.findMany({
          where: { action: { in: ["login", "login_failed", "delete"] } },
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { user: { select: { name: true, email: true } } },
        })
      : [],
    section === "all" || section === "security"
      ? db.cronJobLog.findMany({ orderBy: { ranAt: "desc" }, take: 20 })
      : [],
    section === "all" || section === "security" ? db.activityLog.count() : 0,
    section === "all" || section === "security"
      ? db.activityLog.count({ where: { action: "login" } })
      : 0,
    section === "all" || section === "security"
      ? db.activityLog.count({ where: { action: "login_failed" } })
      : 0,
  ]);

  const settings: Record<string, string> = {};
  let aiApiKeySet = false;
  for (const s of rawSettings) {
    if (s.key === "ai_api_key") {
      aiApiKeySet = Boolean(s.value && s.value.trim().length > 0);
      settings[s.key] = maskSecret(s.value);
    } else {
      settings[s.key] = s.value;
    }
  }

  return NextResponse.json({
    settings,
    ai_api_key_set: aiApiKeySet,
    staff,
    roles: roles.map((r) => {
      let permissions: Record<string, Record<string, boolean>> = {};
      try {
        permissions = JSON.parse(r.permissions || "{}");
      } catch {
        permissions = {};
      }
      return { ...r, permissions };
    }),
    taxRates,
    currencies,
    paymentModes,
    customFields,
    emailTemplates,
    security: {
      totalLogs,
      loginCount,
      failedLoginCount,
      adminCount: staff.filter((u) => u.isAdmin).length,
      inactiveCount: staff.filter((u) => !u.active).length,
      recentLogs,
      cronLogs,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const section = String(body.section || "");

  if (section === "staff") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !email || !password) {
      return NextResponse.json({ error: "Name, email, and password are required." }, { status: 400 });
    }
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
    }
    const passwordHash = await hashPassword(password);
    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash,
        phone: body.phone ? String(body.phone) : null,
        jobTitle: body.jobTitle ? String(body.jobTitle) : null,
        language: String(body.language || "en"),
        active: body.active !== false,
        isAdmin: Boolean(body.isAdmin),
        roleId: body.roleId ? String(body.roleId) : null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        jobTitle: true,
        language: true,
        active: true,
        isAdmin: true,
        roleId: true,
        role: { select: { id: true, name: true } },
        createdAt: true,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.staff",
      entityId: user.id,
      description: `Created staff member ${user.email}`,
      ipAddress: ip,
    });
    return NextResponse.json({ staff: user }, { status: 201 });
  }

  if (section === "roles") {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Role name is required." }, { status: 400 });
    const role = await db.role.create({
      data: {
        name,
        description: body.description ? String(body.description) : null,
        permissions: JSON.stringify(body.permissions || {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.roles",
      entityId: role.id,
      description: `Created role "${role.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ role }, { status: 201 });
  }

  if (section === "custom_fields") {
    const entityType = String(body.entityType || "").trim();
    const label = String(body.label || "").trim();
    const name = String(body.name || label.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
    if (!entityType || !label || !name) {
      return NextResponse.json({ error: "entityType, name, and label are required." }, { status: 400 });
    }
    const cf = await db.customField.create({
      data: {
        entityType,
        name,
        label,
        fieldType: String(body.fieldType || "text"),
        options: body.options ? JSON.stringify(body.options) : null,
        required: Boolean(body.required),
        sortOrder: Number(body.sortOrder) || 0,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.custom_fields",
      entityId: cf.id,
      description: `Created custom field "${cf.label}" on ${cf.entityType}`,
      ipAddress: ip,
    });
    return NextResponse.json({ customField: cf }, { status: 201 });
  }

  if (section === "email_templates") {
    const slug = String(body.slug || "").trim();
    const name = String(body.name || "").trim();
    const subject = String(body.subject || "").trim();
    const tplBody = String(body.body || "");
    if (!slug || !name || !subject) {
      return NextResponse.json({ error: "Slug, name, and subject are required." }, { status: 400 });
    }
    const tpl = await db.emailTemplate.create({
      data: {
        slug,
        name,
        category: String(body.category || "general"),
        subject,
        body: tplBody,
        active: body.active !== false,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.email_templates",
      entityId: tpl.id,
      description: `Created email template "${tpl.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ emailTemplate: tpl }, { status: 201 });
  }

  if (section === "tax_rates") {
    const name = String(body.name || "").trim();
    const rate = Number(body.rate);
    if (!name || Number.isNaN(rate)) {
      return NextResponse.json({ error: "Name and numeric rate are required." }, { status: 400 });
    }
    if (body.isDefault) {
      await db.taxRate.updateMany({ data: { isDefault: false } });
    }
    const taxRate = await db.taxRate.create({
      data: { name, rate, isDefault: Boolean(body.isDefault) },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.tax_rates",
      entityId: taxRate.id,
      description: `Created tax rate "${taxRate.name}" (${taxRate.rate}%)`,
      ipAddress: ip,
    });
    return NextResponse.json({ taxRate }, { status: 201 });
  }

  if (section === "currencies") {
    const code = String(body.code || "").trim().toUpperCase();
    const symbol = String(body.symbol || "").trim();
    const name = String(body.name || "").trim();
    const rate = Number(body.rate) || 1;
    if (!code || !symbol || !name) {
      return NextResponse.json({ error: "Code, symbol, and name are required." }, { status: 400 });
    }
    if (body.isDefault) {
      await db.currency.updateMany({ data: { isDefault: false } });
    }
    const currency = await db.currency.create({
      data: { code, symbol, name, rate, isDefault: Boolean(body.isDefault) },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.currencies",
      entityId: currency.id,
      description: `Created currency ${currency.code}`,
      ipAddress: ip,
    });
    return NextResponse.json({ currency }, { status: 201 });
  }

  if (section === "payment_modes") {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Payment mode name is required." }, { status: 400 });
    const paymentMode = await db.paymentMode.create({
      data: {
        name,
        description: body.description ? String(body.description) : null,
        active: body.active !== false,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "setup.payment_modes",
      entityId: paymentMode.id,
      description: `Created payment mode "${paymentMode.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ paymentMode }, { status: 201 });
  }

  return NextResponse.json({ error: "Invalid section." }, { status: 400 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const section = String(body.section || "settings");

  if (section === "settings") {
    const entries = body.settings as Record<string, string | number | boolean> | undefined;
    const group = String(body.group || "general");
    if (!entries || typeof entries !== "object") {
      return NextResponse.json({ error: "settings object is required." }, { status: 400 });
    }

    const updatedKeys: string[] = [];
    for (const [key, rawVal] of Object.entries(entries)) {
      const val = String(rawVal ?? "");
      if (key === "ai_api_key") {
        // Only update non-empty, non-masked values; allow explicit clear sentinel
        if (val === "__CLEAR__") {
          await db.setting.upsert({
            where: { key },
            create: { key, value: "", group: "ai" },
            update: { value: "", group: "ai" },
          });
          updatedKeys.push(key);
        } else if (val.trim() && !val.includes("••••")) {
          await db.setting.upsert({
            where: { key },
            create: { key, value: val.trim(), group: "ai" },
            update: { value: val.trim(), group: "ai" },
          });
          updatedKeys.push(key);
        }
        continue;
      }

      await db.setting.upsert({
        where: { key },
        create: { key, value: val, group },
        update: { value: val, group },
      });
      updatedKeys.push(key);
    }

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: `setup.${group}`,
      description: `Updated ${updatedKeys.length} setting(s): ${updatedKeys.join(", ")}`,
      ipAddress: ip,
    });

    return NextResponse.json({ updated: true, keys: updatedKeys });
  }

  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  if (section === "staff") {
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.email !== undefined) data.email = String(body.email).trim().toLowerCase();
    if (body.phone !== undefined) data.phone = body.phone ? String(body.phone) : null;
    if (body.jobTitle !== undefined) data.jobTitle = body.jobTitle ? String(body.jobTitle) : null;
    if (body.language !== undefined) data.language = String(body.language);
    if (body.active !== undefined) data.active = Boolean(body.active);
    if (body.isAdmin !== undefined) data.isAdmin = Boolean(body.isAdmin);
    if (body.roleId !== undefined) data.roleId = body.roleId ? String(body.roleId) : null;
    if (typeof body.password === "string" && body.password.trim().length > 0) {
      data.passwordHash = await hashPassword(body.password.trim());
    }
    const staff = await db.user.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        jobTitle: true,
        language: true,
        active: true,
        isAdmin: true,
        roleId: true,
        role: { select: { id: true, name: true } },
        createdAt: true,
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.staff",
      entityId: id,
      description: `Updated staff member ${staff.email}`,
      ipAddress: ip,
    });
    return NextResponse.json({ staff });
  }

  if (section === "roles") {
    const role = await db.role.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.description !== undefined ? { description: body.description ? String(body.description) : null } : {}),
        ...(body.permissions !== undefined ? { permissions: JSON.stringify(body.permissions) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.roles",
      entityId: id,
      description: `Updated role "${role.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ role });
  }

  if (section === "custom_fields") {
    const cf = await db.customField.update({
      where: { id },
      data: {
        ...(body.entityType !== undefined ? { entityType: String(body.entityType) } : {}),
        ...(body.label !== undefined ? { label: String(body.label).trim() } : {}),
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.fieldType !== undefined ? { fieldType: String(body.fieldType) } : {}),
        ...(body.options !== undefined ? { options: body.options ? JSON.stringify(body.options) : null } : {}),
        ...(body.required !== undefined ? { required: Boolean(body.required) } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: Number(body.sortOrder) || 0 } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.custom_fields",
      entityId: id,
      description: `Updated custom field "${cf.label}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ customField: cf });
  }

  if (section === "email_templates") {
    const tpl = await db.emailTemplate.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.category !== undefined ? { category: String(body.category) } : {}),
        ...(body.subject !== undefined ? { subject: String(body.subject).trim() } : {}),
        ...(body.body !== undefined ? { body: String(body.body) } : {}),
        ...(body.active !== undefined ? { active: Boolean(body.active) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.email_templates",
      entityId: id,
      description: `Updated email template "${tpl.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ emailTemplate: tpl });
  }

  if (section === "tax_rates") {
    if (body.isDefault) {
      await db.taxRate.updateMany({ data: { isDefault: false } });
    }
    const taxRate = await db.taxRate.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.rate !== undefined ? { rate: Number(body.rate) } : {}),
        ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.tax_rates",
      entityId: id,
      description: `Updated tax rate "${taxRate.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ taxRate });
  }

  if (section === "currencies") {
    if (body.isDefault) {
      await db.currency.updateMany({ data: { isDefault: false } });
    }
    const currency = await db.currency.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: String(body.code).trim().toUpperCase() } : {}),
        ...(body.symbol !== undefined ? { symbol: String(body.symbol).trim() } : {}),
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.rate !== undefined ? { rate: Number(body.rate) } : {}),
        ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.currencies",
      entityId: id,
      description: `Updated currency ${currency.code}`,
      ipAddress: ip,
    });
    return NextResponse.json({ currency });
  }

  if (section === "payment_modes") {
    const paymentMode = await db.paymentMode.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.description !== undefined ? { description: body.description ? String(body.description) : null } : {}),
        ...(body.active !== undefined ? { active: Boolean(body.active) } : {}),
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "update",
      module: "setup.payment_modes",
      entityId: id,
      description: `Updated payment mode "${paymentMode.name}"`,
      ipAddress: ip,
    });
    return NextResponse.json({ paymentMode });
  }

  return NextResponse.json({ error: "Invalid section." }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const section = searchParams.get("section") || "";
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  if (section === "staff") {
    if (id === auth.user.id) {
      return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
    }
    await db.user.delete({ where: { id } });
  } else if (section === "roles") {
    await db.role.delete({ where: { id } });
  } else if (section === "custom_fields") {
    await db.customField.delete({ where: { id } });
  } else if (section === "email_templates") {
    await db.emailTemplate.delete({ where: { id } });
  } else if (section === "tax_rates") {
    await db.taxRate.delete({ where: { id } });
  } else if (section === "currencies") {
    await db.currency.delete({ where: { id } });
  } else if (section === "payment_modes") {
    await db.paymentMode.delete({ where: { id } });
  } else {
    return NextResponse.json({ error: "Invalid section." }, { status: 400 });
  }

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "delete",
    module: `setup.${section}`,
    entityId: id,
    description: `Deleted ${section} record`,
    ipAddress: ip,
  });

  return NextResponse.json({ deleted: true });
}
