import { z } from "zod";
import { db } from "./db";
import { hasPermission, logActivity, type SessionUser } from "./auth";

export const AI_ACTION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface ActionDiffItem {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface SerializedPendingAction {
  id: string;
  actionType: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string;
  entityHref: string | null;
  summary: string;
  diffs: ActionDiffItem[];
  status: "pending" | "applied" | "rejected" | "expired" | "failed";
  errorMsg: string | null;
  expiresAt: string;
  createdAt: string;
  executedAt: string | null;
}

// ─── Strict Action Schemas ──────────────────────────────────────────────────

const TASK_STATUSES = [
  "Not Started",
  "In Progress",
  "Testing",
  "Awaiting Feedback",
  "Complete",
] as const;

const TASK_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;

const leadCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  title: z.string().trim().max(120).optional().nullable(),
  company: z.string().trim().max(160).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  website: z.string().trim().max(240).optional().nullable(),
  value: z.number().finite().min(0).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  tags: z.string().trim().max(240).optional().nullable(),
  statusId: z.string().trim().min(1).optional().nullable(),
  sourceId: z.string().trim().min(1).optional().nullable(),
  assignedToId: z.string().trim().min(1).optional().nullable(),
});

const leadUpdateSchema = z.object({
  statusId: z.string().trim().min(1).optional().nullable(),
  assignedToId: z.string().trim().min(1).optional().nullable(),
  value: z.number().finite().min(0).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  company: z.string().trim().max(160).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  tags: z.string().trim().max(240).optional().nullable(),
  isLost: z.boolean().optional(),
  isJunk: z.boolean().optional(),
});

const taskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: z.string().trim().optional().nullable(),
  assignedToId: z.string().trim().min(1).optional().nullable(),
  relationType: z
    .enum(["project", "lead", "customer", "invoice", "contract", "ticket"])
    .optional()
    .nullable(),
  relationId: z.string().trim().min(1).optional().nullable(),
  tags: z.string().trim().max(240).optional().nullable(),
});

const taskUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: z.string().trim().optional().nullable(),
  assignedToId: z.string().trim().min(1).optional().nullable(),
  tags: z.string().trim().max(240).optional().nullable(),
});

const ticketUpdateSchema = z.object({
  statusId: z.string().trim().min(1).optional().nullable(),
  priorityId: z.string().trim().min(1).optional().nullable(),
  departmentId: z.string().trim().min(1).optional().nullable(),
  assignedToId: z.string().trim().min(1).optional().nullable(),
});

const ticketReplySchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

const customerUpdateSchema = z.object({
  phone: z.string().trim().max(40).optional().nullable(),
  website: z.string().trim().max(240).optional().nullable(),
  tags: z.string().trim().max(240).optional().nullable(),
  active: z.boolean().optional(),
});

const noteCreateSchema = z.object({
  entityType: z.enum(["lead", "customer", "task", "ticket", "project", "contract", "invoice"]),
  entityId: z.string().trim().min(1),
  content: z.string().trim().min(1).max(3000),
});

const todoCreateSchema = z.object({
  description: z.string().trim().min(1).max(500),
});

const todoCompleteSchema = z.object({
  finished: z.boolean().default(true),
});

const reminderCreateSchema = z.object({
  entityType: z.enum([
    "lead",
    "customer",
    "invoice",
    "estimate",
    "proposal",
    "expense",
    "contract",
    "task",
    "ticket",
  ]),
  entityId: z.string().trim().min(1),
  description: z.string().trim().min(1).max(500),
  remindAt: z.string().trim().min(1),
});

export interface RawAiProposal {
  type: string;
  entityType?: string;
  entityId?: string | null;
  summary?: string;
  changes?: Record<string, unknown>;
}

const ACTION_RBAC: Record<string, { module: string; perm: "view" | "create" | "edit" | "delete" }> = {
  "lead.create": { module: "leads", perm: "create" },
  "lead.update": { module: "leads", perm: "edit" },
  "task.create": { module: "tasks", perm: "create" },
  "task.update": { module: "tasks", perm: "edit" },
  "ticket.update": { module: "tickets", perm: "edit" },
  "ticket.reply": { module: "tickets", perm: "edit" },
  "customer.update": { module: "customers", perm: "edit" },
  "note.create": { module: "customers", perm: "edit" },
  "todo.create": { module: "tasks", perm: "view" },
  "todo.complete": { module: "tasks", perm: "view" },
  "reminder.create": { module: "tasks", perm: "view" },
};

function fmtVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val);
}

function parseDateInput(input: string | null | undefined): Date | null {
  if (!input) return null;
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

function entityHrefFor(entityType: string, entityId: string | null): string | null {
  if (!entityId) {
    if (entityType === "lead") return "/leads";
    if (entityType === "task") return "/tasks";
    if (entityType === "ticket") return "/support";
    if (entityType === "customer") return "/customers";
    return null;
  }
  switch (entityType) {
    case "lead":
      return `/leads`;
    case "task":
      return `/tasks`;
    case "ticket":
      return `/support`;
    case "customer":
      return `/customers/${entityId}`;
    case "project":
      return `/projects/${entityId}`;
    case "contract":
      return `/contracts`;
    case "invoice":
      return `/sales/invoices`;
    default:
      return null;
  }
}

export function serializePendingAction(row: {
  id: string;
  actionType: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string;
  entityHref: string | null;
  summary: string;
  diffJson: string;
  status: string;
  errorMsg: string | null;
  expiresAt: Date;
  createdAt: Date;
  executedAt: Date | null;
}): SerializedPendingAction {
  let diffs: ActionDiffItem[] = [];
  try {
    diffs = JSON.parse(row.diffJson) as ActionDiffItem[];
  } catch {
    diffs = [];
  }
  const isExpired = row.status === "pending" && row.expiresAt.getTime() <= Date.now();
  return {
    id: row.id,
    actionType: row.actionType,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    entityHref: row.entityHref,
    summary: row.summary,
    diffs,
    status: (isExpired ? "expired" : row.status) as SerializedPendingAction["status"],
    errorMsg: row.errorMsg,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    executedAt: row.executedAt ? row.executedAt.toISOString() : null,
  };
}

// ─── Prepare Pending Action (Validates & Builds Real DB Diff) ──────────────

export async function preparePendingAction(
  user: SessionUser,
  raw: RawAiProposal
): Promise<{ action: SerializedPendingAction | null; error?: string }> {
  const actionType = String(raw.type || "").trim();
  const rbac = ACTION_RBAC[actionType];
  if (!rbac) {
    return { action: null, error: `Action "${actionType}" is not supported by Flow AI.` };
  }
  if (!hasPermission(user, rbac.module, rbac.perm)) {
    return {
      action: null,
      error: `You don't have permission (${rbac.module}.${rbac.perm}) to perform "${actionType}".`,
    };
  }

  const changes = (raw.changes && typeof raw.changes === "object" ? raw.changes : {}) as Record<
    string,
    unknown
  >;
  const rawEntityId = typeof raw.entityId === "string" && raw.entityId.trim() ? raw.entityId.trim() : null;

  let entityType = raw.entityType || actionType.split(".")[0];
  let entityId: string | null = rawEntityId;
  let entityLabel = "";
  let summary = String(raw.summary || "").trim();
  let validatedPayload: Record<string, unknown> = {};
  const diffs: ActionDiffItem[] = [];

  try {
    if (actionType === "lead.create") {
      const parsed = leadCreateSchema.parse(changes);
      entityType = "lead";
      entityId = null;
      entityLabel = parsed.name;
      validatedPayload = parsed;
      summary = summary || `Create new lead "${parsed.name}"`;

      const [statusRow, userRow] = await Promise.all([
        parsed.statusId ? db.leadStatus.findUnique({ where: { id: parsed.statusId } }) : null,
        parsed.assignedToId ? db.user.findUnique({ where: { id: parsed.assignedToId } }) : null,
      ]);

      diffs.push({ field: "name", label: "Name", before: "—", after: parsed.name });
      if (parsed.company) diffs.push({ field: "company", label: "Company", before: "—", after: parsed.company });
      if (parsed.email) diffs.push({ field: "email", label: "Email", before: "—", after: parsed.email });
      if (parsed.phone) diffs.push({ field: "phone", label: "Phone", before: "—", after: parsed.phone });
      if (parsed.value !== undefined)
        diffs.push({ field: "value", label: "Deal Value", before: "—", after: `₹${parsed.value.toLocaleString("en-IN")}` });
      if (statusRow) diffs.push({ field: "statusId", label: "Status", before: "—", after: statusRow.name });
      if (userRow) diffs.push({ field: "assignedToId", label: "Assignee", before: "—", after: userRow.name });
      if (parsed.description)
        diffs.push({ field: "description", label: "Description", before: "—", after: parsed.description });
    } else if (actionType === "lead.update") {
      if (!entityId) return { action: null, error: "Could not identify which lead to update." };
      const existing = await db.lead.findUnique({
        where: { id: entityId },
        include: { status: true, assignedTo: { select: { name: true } } },
      });
      if (!existing) return { action: null, error: "Lead not found." };
      const parsed = leadUpdateSchema.parse(changes);
      entityType = "lead";
      entityLabel = existing.company ? `${existing.name} (${existing.company})` : existing.name;
      validatedPayload = parsed;
      summary = summary || `Update lead "${entityLabel}"`;

      if (parsed.statusId !== undefined && parsed.statusId !== existing.statusId) {
        const nextStatus = parsed.statusId
          ? await db.leadStatus.findUnique({ where: { id: parsed.statusId } })
          : null;
        if (parsed.statusId && !nextStatus) return { action: null, error: "Invalid lead status ID." };
        diffs.push({
          field: "statusId",
          label: "Status",
          before: existing.status?.name || "—",
          after: nextStatus?.name || "—",
        });
      }
      if (parsed.assignedToId !== undefined && parsed.assignedToId !== existing.assignedToId) {
        const nextUser = parsed.assignedToId
          ? await db.user.findUnique({ where: { id: parsed.assignedToId }, select: { name: true } })
          : null;
        if (parsed.assignedToId && !nextUser) return { action: null, error: "Invalid assignee ID." };
        diffs.push({
          field: "assignedToId",
          label: "Assignee",
          before: existing.assignedTo?.name || "Unassigned",
          after: nextUser?.name || "Unassigned",
        });
      }
      if (parsed.value !== undefined && parsed.value !== existing.value) {
        diffs.push({
          field: "value",
          label: "Deal Value",
          before: `₹${existing.value.toLocaleString("en-IN")}`,
          after: `₹${parsed.value.toLocaleString("en-IN")}`,
        });
      }
      for (const [k, label] of [
        ["phone", "Phone"],
        ["email", "Email"],
        ["company", "Company"],
        ["description", "Description"],
        ["tags", "Tags"],
        ["isLost", "Marked Lost"],
        ["isJunk", "Marked Junk"],
      ] as const) {
        if (parsed[k] !== undefined && parsed[k] !== existing[k]) {
          diffs.push({ field: k, label, before: fmtVal(existing[k]), after: fmtVal(parsed[k]) });
        }
      }
    } else if (actionType === "task.create") {
      const parsed = taskCreateSchema.parse(changes);
      entityType = "task";
      entityId = null;
      entityLabel = parsed.title;
      validatedPayload = parsed;
      summary = summary || `Create task "${parsed.title}"`;
      const assignee = parsed.assignedToId
        ? await db.user.findUnique({ where: { id: parsed.assignedToId }, select: { name: true } })
        : null;
      diffs.push({ field: "title", label: "Title", before: "—", after: parsed.title });
      diffs.push({ field: "status", label: "Status", before: "—", after: parsed.status || "Not Started" });
      diffs.push({ field: "priority", label: "Priority", before: "—", after: parsed.priority || "Medium" });
      if (parsed.dueDate) diffs.push({ field: "dueDate", label: "Due Date", before: "—", after: parsed.dueDate.slice(0, 10) });
      if (assignee) diffs.push({ field: "assignedToId", label: "Assignee", before: "—", after: assignee.name });
      if (parsed.description) diffs.push({ field: "description", label: "Description", before: "—", after: parsed.description });
    } else if (actionType === "task.update") {
      if (!entityId) return { action: null, error: "Could not identify which task to update." };
      const existing = await db.task.findUnique({
        where: { id: entityId },
        include: { assignedTo: { select: { name: true } } },
      });
      if (!existing) return { action: null, error: "Task not found." };
      const parsed = taskUpdateSchema.parse(changes);
      entityType = "task";
      entityLabel = existing.title;
      validatedPayload = parsed;
      summary = summary || `Update task "${existing.title}"`;

      if (parsed.title !== undefined && parsed.title !== existing.title)
        diffs.push({ field: "title", label: "Title", before: existing.title, after: parsed.title });
      if (parsed.status !== undefined && parsed.status !== existing.status)
        diffs.push({ field: "status", label: "Status", before: existing.status, after: parsed.status });
      if (parsed.priority !== undefined && parsed.priority !== existing.priority)
        diffs.push({ field: "priority", label: "Priority", before: existing.priority, after: parsed.priority });
      if (parsed.dueDate !== undefined) {
        const beforeDate = existing.dueDate ? existing.dueDate.toISOString().slice(0, 10) : "—";
        const afterDate = parsed.dueDate ? parsed.dueDate.slice(0, 10) : "—";
        if (beforeDate !== afterDate)
          diffs.push({ field: "dueDate", label: "Due Date", before: beforeDate, after: afterDate });
      }
      if (parsed.assignedToId !== undefined && parsed.assignedToId !== existing.assignedToId) {
        const nextUser = parsed.assignedToId
          ? await db.user.findUnique({ where: { id: parsed.assignedToId }, select: { name: true } })
          : null;
        if (parsed.assignedToId && !nextUser) return { action: null, error: "Invalid assignee ID." };
        diffs.push({
          field: "assignedToId",
          label: "Assignee",
          before: existing.assignedTo?.name || "Unassigned",
          after: nextUser?.name || "Unassigned",
        });
      }
      if (parsed.description !== undefined && parsed.description !== existing.description)
        diffs.push({
          field: "description",
          label: "Description",
          before: fmtVal(existing.description),
          after: fmtVal(parsed.description),
        });
      if (parsed.tags !== undefined && parsed.tags !== existing.tags)
        diffs.push({ field: "tags", label: "Tags", before: fmtVal(existing.tags), after: fmtVal(parsed.tags) });
    } else if (actionType === "ticket.update") {
      if (!entityId) return { action: null, error: "Could not identify which ticket to update." };
      const existing = await db.ticket.findUnique({
        where: { id: entityId },
        include: {
          status: true,
          priority: true,
          department: true,
          assignedTo: { select: { name: true } },
        },
      });
      if (!existing) return { action: null, error: "Ticket not found." };
      const parsed = ticketUpdateSchema.parse(changes);
      entityType = "ticket";
      entityLabel = `${existing.number}: ${existing.subject}`;
      validatedPayload = parsed;
      summary = summary || `Update ticket ${existing.number}`;

      if (parsed.statusId !== undefined && parsed.statusId !== existing.statusId) {
        const next = parsed.statusId
          ? await db.ticketStatus.findUnique({ where: { id: parsed.statusId } })
          : null;
        if (parsed.statusId && !next) return { action: null, error: "Invalid ticket status ID." };
        diffs.push({ field: "statusId", label: "Status", before: existing.status?.name || "—", after: next?.name || "—" });
      }
      if (parsed.priorityId !== undefined && parsed.priorityId !== existing.priorityId) {
        const next = parsed.priorityId
          ? await db.ticketPriority.findUnique({ where: { id: parsed.priorityId } })
          : null;
        if (parsed.priorityId && !next) return { action: null, error: "Invalid ticket priority ID." };
        diffs.push({ field: "priorityId", label: "Priority", before: existing.priority?.name || "—", after: next?.name || "—" });
      }
      if (parsed.departmentId !== undefined && parsed.departmentId !== existing.departmentId) {
        const next = parsed.departmentId
          ? await db.ticketDepartment.findUnique({ where: { id: parsed.departmentId } })
          : null;
        if (parsed.departmentId && !next) return { action: null, error: "Invalid department ID." };
        diffs.push({ field: "departmentId", label: "Department", before: existing.department?.name || "—", after: next?.name || "—" });
      }
      if (parsed.assignedToId !== undefined && parsed.assignedToId !== existing.assignedToId) {
        const next = parsed.assignedToId
          ? await db.user.findUnique({ where: { id: parsed.assignedToId }, select: { name: true } })
          : null;
        if (parsed.assignedToId && !next) return { action: null, error: "Invalid assignee ID." };
        diffs.push({ field: "assignedToId", label: "Assignee", before: existing.assignedTo?.name || "Unassigned", after: next?.name || "Unassigned" });
      }
    } else if (actionType === "ticket.reply") {
      if (!entityId) return { action: null, error: "Could not identify which ticket to reply to." };
      const existing = await db.ticket.findUnique({ where: { id: entityId } });
      if (!existing) return { action: null, error: "Ticket not found." };
      const parsed = ticketReplySchema.parse(changes);
      entityType = "ticket";
      entityLabel = `${existing.number}: ${existing.subject}`;
      validatedPayload = parsed;
      summary = summary || `Post staff reply to ticket ${existing.number}`;
      diffs.push({ field: "message", label: "Staff Reply", before: "—", after: parsed.message });
    } else if (actionType === "customer.update") {
      if (!entityId) return { action: null, error: "Could not identify which customer to update." };
      const existing = await db.customer.findUnique({ where: { id: entityId } });
      if (!existing) return { action: null, error: "Customer not found." };
      const parsed = customerUpdateSchema.parse(changes);
      entityType = "customer";
      entityLabel = existing.company;
      validatedPayload = parsed;
      summary = summary || `Update customer "${existing.company}"`;
      for (const [k, label] of [
        ["phone", "Phone"],
        ["website", "Website"],
        ["tags", "Tags"],
        ["active", "Active"],
      ] as const) {
        if (parsed[k] !== undefined && parsed[k] !== existing[k]) {
          diffs.push({ field: k, label, before: fmtVal(existing[k]), after: fmtVal(parsed[k]) });
        }
      }
    } else if (actionType === "note.create") {
      const parsed = noteCreateSchema.parse({
        ...changes,
        entityType: changes.entityType || raw.entityType,
        entityId: changes.entityId || entityId,
      });
      entityType = parsed.entityType;
      entityId = parsed.entityId;
      entityLabel = `${parsed.entityType} (${parsed.entityId.slice(0, 8)}…)`;
      validatedPayload = parsed;
      summary = summary || `Add note to ${parsed.entityType}`;
      diffs.push({ field: "content", label: "Note Content", before: "—", after: parsed.content });
    } else if (actionType === "todo.create") {
      const parsed = todoCreateSchema.parse(changes);
      entityType = "todo";
      entityId = null;
      entityLabel = parsed.description;
      validatedPayload = parsed;
      summary = summary || `Add to-do: "${parsed.description}"`;
      diffs.push({ field: "description", label: "To-Do", before: "—", after: parsed.description });
    } else if (actionType === "todo.complete") {
      if (!entityId) return { action: null, error: "Could not identify which to-do to update." };
      const existing = await db.todoItem.findUnique({ where: { id: entityId } });
      if (!existing || existing.userId !== user.id) {
        return { action: null, error: "To-do item not found." };
      }
      const parsed = todoCompleteSchema.parse(changes);
      entityType = "todo";
      entityLabel = existing.description;
      validatedPayload = parsed;
      summary = summary || `${parsed.finished ? "Complete" : "Reopen"} to-do "${existing.description}"`;
      diffs.push({
        field: "finished",
        label: "Status",
        before: existing.finished ? "Done" : "Pending",
        after: parsed.finished ? "Done" : "Pending",
      });
    } else if (actionType === "reminder.create") {
      const parsed = reminderCreateSchema.parse({
        ...changes,
        entityType: changes.entityType || raw.entityType,
        entityId: changes.entityId || entityId,
      });
      const remindDate = parseDateInput(parsed.remindAt);
      if (!remindDate) return { action: null, error: "Invalid reminder date/time." };
      entityType = parsed.entityType;
      entityId = parsed.entityId;
      entityLabel = `${parsed.entityType} reminder`;
      validatedPayload = { ...parsed, remindAt: remindDate.toISOString() };
      summary = summary || `Create reminder for ${remindDate.toISOString().slice(0, 10)}`;
      diffs.push({ field: "description", label: "Reminder", before: "—", after: parsed.description });
      diffs.push({ field: "remindAt", label: "Remind At", before: "—", after: remindDate.toISOString().slice(0, 16).replace("T", " ") });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid action payload.";
    return { action: null, error: `Could not prepare action: ${msg}` };
  }

  if (diffs.length === 0) {
    return { action: null, error: "No changes were detected compared to the current record." };
  }

  const created = await db.aiPendingAction.create({
    data: {
      userId: user.id,
      actionType,
      entityType,
      entityId,
      entityLabel,
      entityHref: entityHrefFor(entityType, entityId),
      summary,
      payloadJson: JSON.stringify(validatedPayload),
      diffJson: JSON.stringify(diffs),
      status: "pending",
      expiresAt: new Date(Date.now() + AI_ACTION_TTL_MS),
    },
  });

  return { action: serializePendingAction(created) };
}

// ─── Execute Approved Action ────────────────────────────────────────────────

export async function executePendingAction(
  user: SessionUser,
  actionId: string,
  ipAddress?: string | null
): Promise<{ ok: boolean; status: number; error?: string; action?: SerializedPendingAction; message?: string }> {
  const row = await db.aiPendingAction.findUnique({ where: { id: actionId } });
  if (!row) {
    return { ok: false, status: 404, error: "Pending action not found." };
  }
  if (row.userId !== user.id && !user.isAdmin) {
    return { ok: false, status: 403, error: "You can only approve your own proposed actions." };
  }
  if (row.status !== "pending") {
    return {
      ok: false,
      status: 409,
      error: `This action was already ${row.status}.`,
      action: serializePendingAction(row),
    };
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    const expired = await db.aiPendingAction.update({
      where: { id: row.id },
      data: { status: "expired" },
    });
    return {
      ok: false,
      status: 410,
      error: "This approval request has expired. Please ask Flow AI again.",
      action: serializePendingAction(expired),
    };
  }

  const rbac = ACTION_RBAC[row.actionType];
  if (!rbac || !hasPermission(user, rbac.module, rbac.perm)) {
    return { ok: false, status: 403, error: "Permission denied for this action." };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
  } catch {
    return { ok: false, status: 500, error: "Corrupted action payload." };
  }

  try {
    let createdEntityId = row.entityId;

    if (row.actionType === "lead.create") {
      const p = leadCreateSchema.parse(payload);
      const lead = await db.lead.create({
        data: {
          name: p.name,
          title: p.title ?? null,
          company: p.company ?? null,
          email: p.email ?? null,
          phone: p.phone ?? null,
          website: p.website ?? null,
          value: p.value ?? 0,
          description: p.description ?? null,
          tags: p.tags ?? null,
          statusId: p.statusId ?? null,
          sourceId: p.sourceId ?? null,
          assignedToId: p.assignedToId ?? null,
        },
      });
      createdEntityId = lead.id;
    } else if (row.actionType === "lead.update" && row.entityId) {
      const p = leadUpdateSchema.parse(payload);
      await db.lead.update({
        where: { id: row.entityId },
        data: p,
      });
    } else if (row.actionType === "task.create") {
      const p = taskCreateSchema.parse(payload);
      const task = await db.task.create({
        data: {
          title: p.title,
          description: p.description ?? null,
          status: p.status ?? "Not Started",
          priority: p.priority ?? "Medium",
          dueDate: parseDateInput(p.dueDate),
          assignedToId: p.assignedToId ?? user.id,
          relationType: p.relationType ?? null,
          relationId: p.relationId ?? null,
          tags: p.tags ?? null,
        },
      });
      createdEntityId = task.id;
    } else if (row.actionType === "task.update" && row.entityId) {
      const p = taskUpdateSchema.parse(payload);
      await db.task.update({
        where: { id: row.entityId },
        data: {
          ...p,
          ...(p.dueDate !== undefined ? { dueDate: parseDateInput(p.dueDate) } : {}),
        },
      });
    } else if (row.actionType === "ticket.update" && row.entityId) {
      const p = ticketUpdateSchema.parse(payload);
      await db.ticket.update({
        where: { id: row.entityId },
        data: p,
      });
    } else if (row.actionType === "ticket.reply" && row.entityId) {
      const p = ticketReplySchema.parse(payload);
      await db.ticketReply.create({
        data: {
          ticketId: row.entityId,
          authorName: user.name,
          isStaff: true,
          message: p.message,
        },
      });
    } else if (row.actionType === "customer.update" && row.entityId) {
      const p = customerUpdateSchema.parse(payload);
      await db.customer.update({
        where: { id: row.entityId },
        data: p,
      });
    } else if (row.actionType === "note.create") {
      const p = noteCreateSchema.parse(payload);
      await db.note.create({
        data: {
          entityType: p.entityType,
          entityId: p.entityId,
          content: p.content,
          authorName: user.name,
        },
      });
    } else if (row.actionType === "todo.create") {
      const p = todoCreateSchema.parse(payload);
      const todo = await db.todoItem.create({
        data: {
          userId: user.id,
          description: p.description,
        },
      });
      createdEntityId = todo.id;
    } else if (row.actionType === "todo.complete" && row.entityId) {
      const p = todoCompleteSchema.parse(payload);
      await db.todoItem.update({
        where: { id: row.entityId, userId: user.id },
        data: {
          finished: p.finished,
          finishedAt: p.finished ? new Date() : null,
        },
      });
    } else if (row.actionType === "reminder.create") {
      const p = reminderCreateSchema.parse(payload);
      await db.reminder.create({
        data: {
          entityType: p.entityType,
          entityId: p.entityId,
          description: p.description,
          remindAt: new Date(p.remindAt),
          userId: user.id,
        },
      });
    } else {
      throw new Error(`Unsupported execution handler: ${row.actionType}`);
    }

    const updated = await db.aiPendingAction.update({
      where: { id: row.id },
      data: {
        status: "applied",
        entityId: createdEntityId,
        entityHref: entityHrefFor(row.entityType, createdEntityId),
        executedAt: new Date(),
      },
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "ai_approved_action",
      module: `ai.${row.actionType}`,
      entityId: createdEntityId,
      description: `Approved Flow AI action: ${row.summary}`,
      ipAddress: ipAddress ?? null,
      metadata: { pendingActionId: row.id, actionType: row.actionType, payload },
    });

    return {
      ok: true,
      status: 200,
      action: serializePendingAction(updated),
      message: `Applied: ${row.summary}`,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Failed to execute action.";
    const failed = await db.aiPendingAction.update({
      where: { id: row.id },
      data: { status: "failed", errorMsg: errMsg },
    });
    return {
      ok: false,
      status: 400,
      error: errMsg,
      action: serializePendingAction(failed),
    };
  }
}

// ─── Reject Pending Action ──────────────────────────────────────────────────

export async function rejectPendingAction(
  user: SessionUser,
  actionId: string
): Promise<{ ok: boolean; status: number; error?: string; action?: SerializedPendingAction }> {
  const row = await db.aiPendingAction.findUnique({ where: { id: actionId } });
  if (!row) return { ok: false, status: 404, error: "Pending action not found." };
  if (row.userId !== user.id && !user.isAdmin) {
    return { ok: false, status: 403, error: "You can only cancel your own proposed actions." };
  }
  if (row.status !== "pending") {
    return {
      ok: false,
      status: 409,
      error: `This action was already ${row.status}.`,
      action: serializePendingAction(row),
    };
  }
  const updated = await db.aiPendingAction.update({
    where: { id: row.id },
    data: { status: "rejected" },
  });
  return { ok: true, status: 200, action: serializePendingAction(updated) };
}
