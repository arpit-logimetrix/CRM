import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export interface LineItem {
  description: string;
  qty: number;
  rate: number;
  taxRate: number;
}

function parseLineItems(raw: unknown): LineItem[] {
  if (Array.isArray(raw)) {
    return raw.map((it) => ({
      description: String(it?.description ?? "").trim(),
      qty: Number(it?.qty) || 0,
      rate: Number(it?.rate) || 0,
      taxRate: Number(it?.taxRate) || 0,
    }));
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parseLineItems(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function computeTotals(itemsRaw: unknown, discountRaw: unknown) {
  const items = parseLineItems(itemsRaw);
  let subtotal = 0;
  let taxTotal = 0;
  for (const item of items) {
    const lineSub = item.qty * item.rate;
    const lineTax = lineSub * (item.taxRate / 100);
    subtotal += lineSub;
    taxTotal += lineTax;
  }
  const discount = Math.max(0, Number(discountRaw) || 0);
  subtotal = round2(subtotal);
  taxTotal = round2(taxTotal);
  const total = round2(Math.max(0, subtotal + taxTotal - discount));
  return {
    items,
    itemsJson: JSON.stringify(items),
    subtotal,
    taxTotal,
    discount: round2(discount),
    total,
  };
}

async function generateNextNumber(
  model: "proposal" | "estimate" | "invoice" | "creditNote",
  prefix: string
): Promise<string> {
  const year = new Date().getFullYear();
  const basePrefix = `${prefix}${year}-`;
  let existing: { number: string }[] = [];
  if (model === "proposal") {
    existing = await db.proposal.findMany({
      where: { number: { startsWith: prefix } },
      select: { number: true },
    });
  } else if (model === "estimate") {
    existing = await db.estimate.findMany({
      where: { number: { startsWith: prefix } },
      select: { number: true },
    });
  } else if (model === "invoice") {
    existing = await db.invoice.findMany({
      where: { number: { startsWith: prefix } },
      select: { number: true },
    });
  } else {
    existing = await db.creditNote.findMany({
      where: { number: { startsWith: prefix } },
      select: { number: true },
    });
  }

  let maxNum = 0;
  for (const row of existing) {
    const m = row.number.match(/(\d+)$/);
    if (m) {
      const val = parseInt(m[1], 10);
      if (val > maxNum) maxNum = val;
    }
  }
  return `${basePrefix}${String(maxNum + 1).padStart(4, "0")}`;
}

async function recalcInvoiceStatus(
  tx: Omit<typeof db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">,
  invoiceId: string
) {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { payments: true },
  });
  if (!inv) return null;
  const amountPaid = round2(inv.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0));
  let status = inv.status;
  if (amountPaid >= inv.total && inv.total > 0) {
    status = "Paid";
  } else if (amountPaid > 0) {
    status = "Partially Paid";
  } else if (status === "Paid" || status === "Partially Paid") {
    status = "Unpaid";
  }
  return tx.invoice.update({
    where: { id: invoiceId },
    data: { amountPaid, status },
  });
}

async function getLookups() {
  const [customers, taxRates, paymentModes, items, invoices] = await Promise.all([
    db.customer.findMany({
      select: { id: true, company: true, currency: true },
      orderBy: { company: "asc" },
    }),
    db.taxRate.findMany({ orderBy: { rate: "asc" } }),
    db.paymentMode.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.item.findMany({ orderBy: { name: "asc" } }),
    db.invoice.findMany({
      select: { id: true, number: true, customerId: true, total: true, amountPaid: true, status: true, currency: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return { customers, taxRates, paymentModes, items, invoices };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const type = (searchParams.get("type") || "invoices").toLowerCase();
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const status = (searchParams.get("status") || "").trim();
  const isTemplateParam = searchParams.get("isTemplate");

  try {
    const lookups = await getLookups();

    if (type === "proposals") {
      const where: Record<string, unknown> = {};
      if (status) where.status = status;
      if (isTemplateParam === "true") where.isTemplate = true;
      if (isTemplateParam === "false") where.isTemplate = false;
      const rows = await db.proposal.findMany({
        where,
        include: { customer: { select: { id: true, company: true } } },
        orderBy: { createdAt: "desc" },
      });
      const data = q
        ? rows.filter(
            (r) =>
              r.number.toLowerCase().includes(q) ||
              r.subject.toLowerCase().includes(q) ||
              (r.toName ?? "").toLowerCase().includes(q) ||
              (r.customer?.company ?? "").toLowerCase().includes(q)
          )
        : rows;
      return NextResponse.json({ data, lookups });
    }

    if (type === "estimates") {
      const where: Record<string, unknown> = {};
      if (status) where.status = status;
      const rows = await db.estimate.findMany({
        where,
        include: { customer: { select: { id: true, company: true } } },
        orderBy: { createdAt: "desc" },
      });
      const data = q
        ? rows.filter(
            (r) =>
              r.number.toLowerCase().includes(q) ||
              (r.customer?.company ?? "").toLowerCase().includes(q) ||
              (r.notes ?? "").toLowerCase().includes(q)
          )
        : rows;
      return NextResponse.json({ data, lookups });
    }

    if (type === "invoices") {
      const where: Record<string, unknown> = {};
      if (status) where.status = status;
      const rows = await db.invoice.findMany({
        where,
        include: {
          customer: { select: { id: true, company: true, billingStreet: true, billingCity: true, billingState: true, billingZip: true, billingCountry: true, vatNumber: true, phone: true } },
          payments: { orderBy: { paidAt: "desc" } },
          creditNotes: { select: { id: true, number: true, total: true, remainingCredit: true, status: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      const enriched = rows.map((r) => ({
        ...r,
        balanceDue: round2(Math.max(0, r.total - r.amountPaid)),
      }));
      const data = q
        ? enriched.filter(
            (r) =>
              r.number.toLowerCase().includes(q) ||
              (r.customer?.company ?? "").toLowerCase().includes(q) ||
              (r.notes ?? "").toLowerCase().includes(q)
          )
        : enriched;
      return NextResponse.json({ data, lookups });
    }

    if (type === "payments") {
      const rows = await db.payment.findMany({
        include: {
          invoice: {
            select: {
              id: true,
              number: true,
              total: true,
              amountPaid: true,
              currency: true,
              status: true,
              customer: { select: { id: true, company: true } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
      });
      const data = q
        ? rows.filter(
            (r) =>
              r.invoice.number.toLowerCase().includes(q) ||
              (r.invoice.customer?.company ?? "").toLowerCase().includes(q) ||
              (r.reference ?? "").toLowerCase().includes(q) ||
              r.paymentMode.toLowerCase().includes(q)
          )
        : rows;
      return NextResponse.json({ data, lookups });
    }

    if (type === "credit_notes") {
      const where: Record<string, unknown> = {};
      if (status) where.status = status;
      const rows = await db.creditNote.findMany({
        where,
        include: {
          customer: { select: { id: true, company: true } },
          invoice: { select: { id: true, number: true, total: true, amountPaid: true, status: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      const data = q
        ? rows.filter(
            (r) =>
              r.number.toLowerCase().includes(q) ||
              (r.customer?.company ?? "").toLowerCase().includes(q) ||
              (r.invoice?.number ?? "").toLowerCase().includes(q) ||
              (r.reason ?? "").toLowerCase().includes(q)
          )
        : rows;
      return NextResponse.json({ data, lookups });
    }

    if (type === "items") {
      const rows = await db.item.findMany({ orderBy: { name: "asc" } });
      const data = q
        ? rows.filter(
            (r) =>
              r.name.toLowerCase().includes(q) ||
              (r.description ?? "").toLowerCase().includes(q) ||
              (r.groupName ?? "").toLowerCase().includes(q)
          )
        : rows;
      return NextResponse.json({ data, lookups });
    }

    return NextResponse.json({ error: `Unknown sales type: ${type}` }, { status: 400 });
  } catch (err) {
    console.error("GET /api/sales error:", err);
    return NextResponse.json({ error: "Failed to load sales records." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();
    const type = String(body.type || "").toLowerCase();

    if (type === "proposal") {
      const prefix = "PROP-";
      const number = String(body.number || "").trim() || (await generateNextNumber("proposal", prefix));
      const existing = await db.proposal.findUnique({ where: { number } });
      if (existing) {
        return NextResponse.json({ error: `Proposal number "${number}" already exists.` }, { status: 409 });
      }
      if (!String(body.subject || "").trim()) {
        return NextResponse.json({ error: "Proposal subject is required." }, { status: 400 });
      }
      const totals = computeTotals(body.itemsJson, body.discount);
      const created = await db.proposal.create({
        data: {
          number,
          subject: String(body.subject).trim(),
          customerId: body.customerId || null,
          toName: body.toName ? String(body.toName).trim() : null,
          toEmail: body.toEmail ? String(body.toEmail).trim() : null,
          status: String(body.status || "Draft"),
          currency: String(body.currency || "INR"),
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          discount: totals.discount,
          total: totals.total,
          content: body.content ? String(body.content) : null,
          itemsJson: totals.itemsJson,
          validUntil: body.validUntil ? new Date(body.validUntil) : null,
          isTemplate: Boolean(body.isTemplate),
        },
        include: { customer: { select: { id: true, company: true } } },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: created.id,
        description: `Created proposal ${created.number}: ${created.subject}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (type === "estimate") {
      const prefix = String(body.prefix || "EST-").trim() || "EST-";
      const number = String(body.number || "").trim() || (await generateNextNumber("estimate", prefix));
      const existing = await db.estimate.findUnique({ where: { number } });
      if (existing) {
        return NextResponse.json({ error: `Estimate number "${number}" already exists.` }, { status: 409 });
      }
      const totals = computeTotals(body.itemsJson, body.discount);
      const created = await db.estimate.create({
        data: {
          number,
          prefix,
          customerId: body.customerId || null,
          status: String(body.status || "Draft"),
          currency: String(body.currency || "INR"),
          issueDate: body.issueDate ? new Date(body.issueDate) : new Date(),
          expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          discount: totals.discount,
          total: totals.total,
          itemsJson: totals.itemsJson,
          notes: body.notes ? String(body.notes) : null,
          terms: body.terms ? String(body.terms) : null,
        },
        include: { customer: { select: { id: true, company: true } } },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: created.id,
        description: `Created estimate ${created.number}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (type === "invoice") {
      const prefix = String(body.prefix || "INV-").trim() || "INV-";
      const number = String(body.number || "").trim() || (await generateNextNumber("invoice", prefix));
      const existing = await db.invoice.findUnique({ where: { number } });
      if (existing) {
        return NextResponse.json({ error: `Invoice number "${number}" already exists.` }, { status: 409 });
      }
      const totals = computeTotals(body.itemsJson, body.discount);
      const created = await db.invoice.create({
        data: {
          number,
          prefix,
          customerId: body.customerId || null,
          status: String(body.status || "Unpaid"),
          currency: String(body.currency || "INR"),
          issueDate: body.issueDate ? new Date(body.issueDate) : new Date(),
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          discount: totals.discount,
          total: totals.total,
          amountPaid: 0,
          itemsJson: totals.itemsJson,
          notes: body.notes ? String(body.notes) : null,
          terms: body.terms ? String(body.terms) : null,
        },
        include: {
          customer: { select: { id: true, company: true } },
          payments: true,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: created.id,
        description: `Created invoice ${created.number} (${totals.total})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (type === "payment") {
      const invoiceId = String(body.invoiceId || "").trim();
      const amount = round2(Number(body.amount) || 0);
      if (!invoiceId || amount <= 0) {
        return NextResponse.json({ error: "Invoice and positive payment amount are required." }, { status: 400 });
      }
      const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) {
        return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
      }
      const balanceDue = round2(Math.max(0, invoice.total - invoice.amountPaid));
      if (amount > balanceDue + 0.01 && balanceDue > 0) {
        return NextResponse.json(
          { error: `Payment amount exceeds invoice balance due (${balanceDue}).` },
          { status: 400 }
        );
      }

      const result = await db.$transaction(async (tx) => {
        const payment = await tx.payment.create({
          data: {
            invoiceId,
            amount,
            paymentMode: String(body.paymentMode || "Bank Transfer"),
            reference: body.reference ? String(body.reference).trim() : null,
            note: body.note ? String(body.note) : null,
            paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
          },
          include: {
            invoice: { select: { id: true, number: true, total: true, status: true } },
          },
        });
        const updatedInvoice = await recalcInvoiceStatus(tx, invoiceId);
        return { payment, updatedInvoice };
      });

      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: result.payment.id,
        description: `Recorded payment of ${amount} for invoice ${invoice.number} (status: ${result.updatedInvoice?.status})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: result.payment, invoice: result.updatedInvoice }, { status: 201 });
    }

    if (type === "credit_note") {
      const prefix = "CN-";
      const number = String(body.number || "").trim() || (await generateNextNumber("creditNote", prefix));
      const existing = await db.creditNote.findUnique({ where: { number } });
      if (existing) {
        return NextResponse.json({ error: `Credit note number "${number}" already exists.` }, { status: 409 });
      }
      const hasItems = Array.isArray(body.itemsJson)
        ? body.itemsJson.length > 0
        : typeof body.itemsJson === "string" && body.itemsJson !== "[]" && body.itemsJson.trim() !== "";
      const totals = hasItems ? computeTotals(body.itemsJson, body.discount) : null;
      const total = totals ? totals.total : round2(Number(body.total) || 0);
      if (total <= 0) {
        return NextResponse.json({ error: "Credit note total must be greater than 0." }, { status: 400 });
      }

      const invoiceId = body.invoiceId || null;
      const applyNow = Boolean(body.applyToInvoice) && Boolean(invoiceId);
      let remainingCredit = total;

      if (invoiceId) {
        const inv = await db.invoice.findUnique({ where: { id: invoiceId } });
        if (!inv) {
          return NextResponse.json({ error: "Referenced invoice not found." }, { status: 404 });
        }
        const balanceDue = round2(Math.max(0, inv.total - inv.amountPaid));
        if (applyNow && total > balanceDue + 0.01) {
          return NextResponse.json(
            { error: `Credit note total (${total}) exceeds invoice balance due (${balanceDue}).` },
            { status: 400 }
          );
        }
      }

      const created = await db.$transaction(async (tx) => {
        if (applyNow && invoiceId) {
          const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
          if (inv) {
            const balanceDue = round2(Math.max(0, inv.total - inv.amountPaid));
            const applied = round2(Math.min(total, balanceDue));
            if (applied > 0) {
              await tx.payment.create({
                data: {
                  invoiceId,
                  amount: applied,
                  paymentMode: "Credit Note",
                  reference: number,
                  note: body.reason ? `Applied credit note ${number}: ${body.reason}` : `Applied credit note ${number}`,
                  paidAt: body.issueDate ? new Date(body.issueDate) : new Date(),
                },
              });
              await recalcInvoiceStatus(tx, invoiceId);
              remainingCredit = round2(Math.max(0, total - applied));
            }
          }
        }
        return tx.creditNote.create({
          data: {
            number,
            customerId: body.customerId || null,
            invoiceId,
            status: remainingCredit === 0 ? "Closed" : String(body.status || "Open"),
            currency: String(body.currency || "INR"),
            total,
            remainingCredit,
            itemsJson: totals ? totals.itemsJson : "[]",
            reason: body.reason ? String(body.reason) : null,
            issueDate: body.issueDate ? new Date(body.issueDate) : new Date(),
          },
          include: {
            customer: { select: { id: true, company: true } },
            invoice: { select: { id: true, number: true, total: true, amountPaid: true, status: true } },
          },
        });
      });

      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: created.id,
        description: `Created credit note ${created.number} (${total})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (type === "item") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Item name is required." }, { status: 400 });
      }
      const created = await db.item.create({
        data: {
          name,
          description: body.description ? String(body.description) : null,
          rate: round2(Number(body.rate) || 0),
          unit: body.unit ? String(body.unit).trim() : "unit",
          taxRate: Number(body.taxRate) >= 0 ? Number(body.taxRate) : 18,
          taxName: body.taxName ? String(body.taxName).trim() : `GST ${Number(body.taxRate) || 18}%`,
          groupName: body.groupName ? String(body.groupName).trim() : null,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "create",
        module: "sales",
        entityId: created.id,
        description: `Created catalog item ${created.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    return NextResponse.json({ error: `Unknown sales type: ${type}` }, { status: 400 });
  } catch (err) {
    console.error("POST /api/sales error:", err);
    return NextResponse.json({ error: "Failed to create sales record." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  try {
    const body = await req.json();
    const type = String(body.type || "").toLowerCase();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }

    if (type === "proposal") {
      const existing = await db.proposal.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Proposal not found." }, { status: 404 });

      const data: Record<string, unknown> = {};
      if (body.number !== undefined && String(body.number).trim() !== existing.number) {
        const num = String(body.number).trim();
        const dup = await db.proposal.findUnique({ where: { number: num } });
        if (dup) return NextResponse.json({ error: `Proposal number "${num}" already exists.` }, { status: 409 });
        data.number = num;
      }
      if (body.subject !== undefined) data.subject = String(body.subject).trim();
      if (body.customerId !== undefined) data.customerId = body.customerId || null;
      if (body.toName !== undefined) data.toName = body.toName ? String(body.toName).trim() : null;
      if (body.toEmail !== undefined) data.toEmail = body.toEmail ? String(body.toEmail).trim() : null;
      if (body.status !== undefined) data.status = String(body.status);
      if (body.currency !== undefined) data.currency = String(body.currency);
      if (body.content !== undefined) data.content = body.content ? String(body.content) : null;
      if (body.validUntil !== undefined) data.validUntil = body.validUntil ? new Date(body.validUntil) : null;
      if (body.isTemplate !== undefined) data.isTemplate = Boolean(body.isTemplate);
      if (body.itemsJson !== undefined || body.discount !== undefined) {
        const totals = computeTotals(
          body.itemsJson !== undefined ? body.itemsJson : existing.itemsJson,
          body.discount !== undefined ? body.discount : existing.discount
        );
        data.itemsJson = totals.itemsJson;
        data.subtotal = totals.subtotal;
        data.taxTotal = totals.taxTotal;
        data.discount = totals.discount;
        data.total = totals.total;
      }
      const updated = await db.proposal.update({
        where: { id },
        data,
        include: { customer: { select: { id: true, company: true } } },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "sales",
        entityId: updated.id,
        description: `Updated proposal ${updated.number} (${updated.status})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    if (type === "estimate") {
      const existing = await db.estimate.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Estimate not found." }, { status: 404 });

      const data: Record<string, unknown> = {};
      if (body.number !== undefined && String(body.number).trim() !== existing.number) {
        const num = String(body.number).trim();
        const dup = await db.estimate.findUnique({ where: { number: num } });
        if (dup) return NextResponse.json({ error: `Estimate number "${num}" already exists.` }, { status: 409 });
        data.number = num;
      }
      if (body.customerId !== undefined) data.customerId = body.customerId || null;
      if (body.status !== undefined) data.status = String(body.status);
      if (body.currency !== undefined) data.currency = String(body.currency);
      if (body.issueDate !== undefined) data.issueDate = body.issueDate ? new Date(body.issueDate) : existing.issueDate;
      if (body.expiryDate !== undefined) data.expiryDate = body.expiryDate ? new Date(body.expiryDate) : null;
      if (body.notes !== undefined) data.notes = body.notes ? String(body.notes) : null;
      if (body.terms !== undefined) data.terms = body.terms ? String(body.terms) : null;
      if (body.itemsJson !== undefined || body.discount !== undefined) {
        const totals = computeTotals(
          body.itemsJson !== undefined ? body.itemsJson : existing.itemsJson,
          body.discount !== undefined ? body.discount : existing.discount
        );
        data.itemsJson = totals.itemsJson;
        data.subtotal = totals.subtotal;
        data.taxTotal = totals.taxTotal;
        data.discount = totals.discount;
        data.total = totals.total;
      }
      const updated = await db.estimate.update({
        where: { id },
        data,
        include: { customer: { select: { id: true, company: true } } },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "sales",
        entityId: updated.id,
        description: `Updated estimate ${updated.number} (${updated.status})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    if (type === "invoice") {
      const existing = await db.invoice.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });

      const data: Record<string, unknown> = {};
      if (body.number !== undefined && String(body.number).trim() !== existing.number) {
        const num = String(body.number).trim();
        const dup = await db.invoice.findUnique({ where: { number: num } });
        if (dup) return NextResponse.json({ error: `Invoice number "${num}" already exists.` }, { status: 409 });
        data.number = num;
      }
      if (body.customerId !== undefined) data.customerId = body.customerId || null;
      if (body.status !== undefined) data.status = String(body.status);
      if (body.currency !== undefined) data.currency = String(body.currency);
      if (body.issueDate !== undefined) data.issueDate = body.issueDate ? new Date(body.issueDate) : existing.issueDate;
      if (body.dueDate !== undefined) data.dueDate = body.dueDate ? new Date(body.dueDate) : null;
      if (body.notes !== undefined) data.notes = body.notes ? String(body.notes) : null;
      if (body.terms !== undefined) data.terms = body.terms ? String(body.terms) : null;
      if (body.itemsJson !== undefined || body.discount !== undefined) {
        const totals = computeTotals(
          body.itemsJson !== undefined ? body.itemsJson : existing.itemsJson,
          body.discount !== undefined ? body.discount : existing.discount
        );
        data.itemsJson = totals.itemsJson;
        data.subtotal = totals.subtotal;
        data.taxTotal = totals.taxTotal;
        data.discount = totals.discount;
        data.total = totals.total;
      }
      const updated = await db.$transaction(async (tx) => {
        await tx.invoice.update({ where: { id }, data });
        if (body.itemsJson !== undefined || body.discount !== undefined) {
          await recalcInvoiceStatus(tx, id);
        }
        return tx.invoice.findUnique({
          where: { id },
          include: {
            customer: { select: { id: true, company: true } },
            payments: true,
          },
        });
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "sales",
        entityId: id,
        description: `Updated invoice ${updated?.number} (${updated?.status})`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    if (type === "credit_note") {
      const existing = await db.creditNote.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Credit note not found." }, { status: 404 });

      if (body.action === "apply") {
        const invoiceId = String(body.invoiceId || existing.invoiceId || "").trim();
        const amount = round2(Number(body.amount) || 0);
        if (!invoiceId || amount <= 0) {
          return NextResponse.json({ error: "Invoice and positive credit amount are required." }, { status: 400 });
        }
        if (existing.status === "Void" || existing.remainingCredit <= 0) {
          return NextResponse.json({ error: "No remaining credit available on this credit note." }, { status: 400 });
        }
        if (amount > existing.remainingCredit + 0.01) {
          return NextResponse.json(
            { error: `Amount (${amount}) exceeds remaining credit (${existing.remainingCredit}).` },
            { status: 400 }
          );
        }
        const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
        if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
        const balanceDue = round2(Math.max(0, invoice.total - invoice.amountPaid));
        if (amount > balanceDue + 0.01) {
          return NextResponse.json(
            { error: `Amount (${amount}) exceeds invoice balance due (${balanceDue}).` },
            { status: 400 }
          );
        }

        const updated = await db.$transaction(async (tx) => {
          await tx.payment.create({
            data: {
              invoiceId,
              amount,
              paymentMode: "Credit Note",
              reference: existing.number,
              note: `Applied credit note ${existing.number}`,
              paidAt: new Date(),
            },
          });
          await recalcInvoiceStatus(tx, invoiceId);
          const nextRemaining = round2(Math.max(0, existing.remainingCredit - amount));
          return tx.creditNote.update({
            where: { id },
            data: {
              invoiceId,
              remainingCredit: nextRemaining,
              status: nextRemaining === 0 ? "Closed" : "Open",
            },
            include: {
              customer: { select: { id: true, company: true } },
              invoice: { select: { id: true, number: true, total: true, amountPaid: true, status: true } },
            },
          });
        });

        await logActivity({
          userId: auth.user.id,
          userEmail: auth.user.email,
          action: "update",
          module: "sales",
          entityId: id,
          description: `Applied credit ${amount} from ${existing.number} to invoice ${invoice.number}`,
          ipAddress: ip,
        });
        return NextResponse.json({ data: updated });
      }

      const data: Record<string, unknown> = {};
      if (body.status !== undefined) data.status = String(body.status);
      if (body.reason !== undefined) data.reason = body.reason ? String(body.reason) : null;
      if (body.customerId !== undefined) data.customerId = body.customerId || null;
      const updated = await db.creditNote.update({
        where: { id },
        data,
        include: {
          customer: { select: { id: true, company: true } },
          invoice: { select: { id: true, number: true, total: true, amountPaid: true, status: true } },
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "sales",
        entityId: id,
        description: `Updated credit note ${updated.number}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    if (type === "item") {
      const updated = await db.item.update({
        where: { id },
        data: {
          name: body.name !== undefined ? String(body.name).trim() : undefined,
          description: body.description !== undefined ? (body.description ? String(body.description) : null) : undefined,
          rate: body.rate !== undefined ? round2(Number(body.rate) || 0) : undefined,
          unit: body.unit !== undefined ? String(body.unit).trim() : undefined,
          taxRate: body.taxRate !== undefined ? Number(body.taxRate) : undefined,
          taxName: body.taxName !== undefined ? String(body.taxName).trim() : undefined,
          groupName: body.groupName !== undefined ? (body.groupName ? String(body.groupName).trim() : null) : undefined,
        },
      });
      await logActivity({
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: "update",
        module: "sales",
        entityId: updated.id,
        description: `Updated catalog item ${updated.name}`,
        ipAddress: ip,
      });
      return NextResponse.json({ data: updated });
    }

    return NextResponse.json({ error: `Unknown sales type: ${type}` }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/sales error:", err);
    return NextResponse.json({ error: "Failed to update sales record." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const type = (searchParams.get("type") || "").toLowerCase();
  const id = (searchParams.get("id") || "").trim();
  if (!type || !id) {
    return NextResponse.json({ error: "type and id are required." }, { status: 400 });
  }

  try {
    if (type === "proposal") {
      await db.proposal.delete({ where: { id } });
    } else if (type === "estimate") {
      await db.estimate.delete({ where: { id } });
    } else if (type === "invoice") {
      await db.invoice.delete({ where: { id } });
    } else if (type === "payment") {
      const existing = await db.payment.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
      await db.$transaction(async (tx) => {
        await tx.payment.delete({ where: { id } });
        await recalcInvoiceStatus(tx, existing.invoiceId);
      });
    } else if (type === "credit_note") {
      await db.creditNote.delete({ where: { id } });
    } else if (type === "item") {
      await db.item.delete({ where: { id } });
    } else {
      return NextResponse.json({ error: `Unknown sales type: ${type}` }, { status: 400 });
    }

    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "sales",
      entityId: id,
      description: `Deleted ${type} ${id}`,
      ipAddress: ip,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/sales error:", err);
    return NextResponse.json({ error: "Failed to delete sales record." }, { status: 500 });
  }
}
