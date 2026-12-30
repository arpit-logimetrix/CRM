"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  LifeBuoy,
  Plus,
  Search,
  Printer,
  Trash2,
  Send,
  ShieldAlert,
  Mail,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Tabs,
  Textarea,
  statusTone,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";
import { formatDate } from "@/lib/format";

const PAGE_SIZE = 25;

interface NamedRef {
  id: string;
  name: string;
  color?: string;
  email?: string | null;
  _count?: { tickets: number };
}

interface PredefinedReply {
  id: string;
  title: string;
  body: string;
}

interface SpamFilter {
  id: string;
  type: string;
  value: string;
  active: boolean;
}

interface PipeLog {
  id: string;
  email: string;
  subject: string;
  status: string;
  message: string | null;
  createdAt: string;
}

interface TicketReply {
  id: string;
  authorName: string;
  isStaff: boolean;
  message: string;
  createdAt: string;
}

interface Ticket {
  id: string;
  number: string;
  subject: string;
  message: string;
  customerId: string | null;
  customer: { id: string; company: string } | null;
  requester: string | null;
  requesterEmail: string | null;
  departmentId: string | null;
  department: NamedRef | null;
  statusId: string | null;
  status: NamedRef | null;
  priorityId: string | null;
  priority: NamedRef | null;
  serviceId: string | null;
  service: NamedRef | null;
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
  replies: TicketReply[];
}

const emptyTicketForm = {
  subject: "",
  message: "",
  customerId: "",
  requester: "",
  requesterEmail: "",
  departmentId: "",
  statusId: "",
  priorityId: "",
  serviceId: "",
  assignedToId: "",
};

export default function TicketsPage() {
  const toast = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [customers, setCustomers] = useState<{ id: string; company: string }[]>([]);
  const [staff, setStaff] = useState<{ id: string; name: string; email: string }[]>([]);
  const [departments, setDepartments] = useState<NamedRef[]>([]);
  const [statuses, setStatuses] = useState<NamedRef[]>([]);
  const [priorities, setPriorities] = useState<NamedRef[]>([]);
  const [services, setServices] = useState<NamedRef[]>([]);
  const [predefinedReplies, setPredefinedReplies] = useState<PredefinedReply[]>([]);
  const [spamFilters, setSpamFilters] = useState<SpamFilter[]>([]);
  const [pipeLogs, setPipeLogs] = useState<PipeLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [mainTab, setMainTab] = useState<"tickets" | "config">("tickets");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyTicketForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [selectedPredef, setSelectedPredef] = useState("");

  // Config inputs
  const [deptName, setDeptName] = useState("");
  const [deptEmail, setDeptEmail] = useState("");
  const [statusName, setStatusName] = useState("");
  const [statusColor, setStatusColor] = useState("#1D4ED8");
  const [prioName, setPrioName] = useState("");
  const [prioColor, setPrioColor] = useState("#DC2626");
  const [serviceName, setServiceName] = useState("");
  const [prTitle, setPrTitle] = useState("");
  const [prBody, setPrBody] = useState("");
  const [sfType, setSfType] = useState("sender");
  const [sfValue, setSfValue] = useState("");
  const [simEmail, setSimEmail] = useState("");
  const [simSubject, setSimSubject] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("statusId", statusFilter);
    if (priorityFilter !== "all") params.set("priorityId", priorityFilter);
    if (deptFilter !== "all") params.set("departmentId", deptFilter);
    if (q.trim()) params.set("q", q.trim());

    const res = await fetch(`/api/tickets?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setTickets(data.tickets || []);
      setCustomers(data.customers || []);
      setStaff(data.staff || []);
      setDepartments(data.departments || []);
      setStatuses(data.statuses || []);
      setPriorities(data.priorities || []);
      setServices(data.services || []);
      setPredefinedReplies(data.predefinedReplies || []);
      setSpamFilters(data.spamFilters || []);
      setPipeLogs(data.pipeLogs || []);
    }
    setLoading(false);
  }, [statusFilter, priorityFilter, deptFilter, q]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, priorityFilter, deptFilter, q]);

  const totalPages = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedTickets = tickets.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const activeTicket = tickets.find((t) => t.id === activeTicketId) || null;

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Failed to create ticket.";
        setFormError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Ticket created.");
      setCreateOpen(false);
      setForm(emptyTicketForm);
      await load();
    } catch {
      const msg = "Network error while creating ticket.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function updateTicket(id: string, patch: Record<string, unknown>) {
    try {
      const res = await fetch("/api/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      if (res.ok) {
        toast.success("Ticket updated.");
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to update ticket.");
      }
    } catch {
      toast.error("Network error while updating ticket.");
    }
  }

  async function deleteTicket(id: string) {
    if (!confirm("Delete this support ticket?")) return;
    try {
      const res = await fetch(`/api/tickets?type=ticket&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Ticket deleted.");
        if (activeTicketId === id) setActiveTicketId(null);
        await load();
      } else {
        toast.error("Failed to delete ticket.");
      }
    } catch {
      toast.error("Network error while deleting ticket.");
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_reply",
          ticketId: activeTicket.id,
          message: replyText,
          isStaff: true,
        }),
      });
      if (res.ok) {
        toast.success("Reply sent.");
        setReplyText("");
        setSelectedPredef("");
        await load();
      } else {
        toast.error("Failed to send reply.");
      }
    } catch {
      toast.error("Network error while sending reply.");
    }
  }

  function insertPredefined(id: string) {
    setSelectedPredef(id);
    const found = predefinedReplies.find((p) => p.id === id);
    if (found) {
      setReplyText((prev) => (prev ? `${prev}\n\n${found.body}` : found.body));
    }
  }

  async function postConfig(payload: Record<string, unknown>, onSuccess: () => void) {
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        toast.success("Saved configuration.");
        onSuccess();
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to save configuration.");
      }
    } catch {
      toast.error("Network error while saving configuration.");
    }
  }

  async function deleteConfig(type: string, id: string) {
    try {
      const res = await fetch(`/api/tickets?type=${type}&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Item deleted.");
        await load();
      } else {
        toast.error("Failed to delete item.");
      }
    } catch {
      toast.error("Network error while deleting item.");
    }
  }

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const t = p.get("tab");
    if (t === "config" || t === "tickets") setMainTab(t);
    if (p.get("new") === "1") setCreateOpen(true);
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Support Tickets"
        subtitle="Helpdesk queue, predefined replies, spam filters, and email pipe logs"
        actions={
          <>
            <Tabs
              active={mainTab}
              onChange={(k) => setMainTab(k as "tickets" | "config")}
              tabs={[
                { key: "tickets", label: "Tickets", count: tickets.length },
                { key: "config", label: "Configuration" },
              ]}
            />
            {mainTab === "tickets" && (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New Ticket
              </Button>
            )}
          </>
        }
      />

      <div className="p-6 space-y-5">
        {mainTab === "tickets" ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
                <Input
                  placeholder="Search ticket #, subject, requester..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-8"
                />
              </div>
              <div className="w-40">
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">All Statuses</option>
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-40">
                <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                  <option value="all">All Priorities</option>
                  {priorities.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-44">
                <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                  <option value="all">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
              {(statusFilter !== "all" || priorityFilter !== "all" || deptFilter !== "all" || q) && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setStatusFilter("all");
                    setPriorityFilter("all");
                    setDeptFilter("all");
                    setQ("");
                  }}
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </Button>
              )}
            </div>

            <Card className="overflow-hidden">
              {loading ? (
                <TableSkeleton rows={6} cols={8} />
              ) : tickets.length === 0 ? (
                <EmptyState
                  icon={<LifeBuoy className="h-5 w-5" />}
                  title="No tickets found"
                  description="Open a new support ticket or configure helpdesk queues."
                  action={
                    <Button variant="primary" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-3.5 w-3.5" /> New Ticket
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs font-medium text-[#525252]">
                        <tr>
                          <th className="px-4 py-2.5">Ticket</th>
                          <th className="px-4 py-2.5">Requester</th>
                          <th className="px-4 py-2.5">Department</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Priority</th>
                          <th className="px-4 py-2.5">Assignee</th>
                          <th className="px-4 py-2.5">Updated</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E8EC]">
                        {pagedTickets.map((t) => (
                          <tr
                            key={t.id}
                            tabIndex={0}
                            onClick={() => setActiveTicketId(t.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setActiveTicketId(t.id);
                              }
                            }}
                            className="cursor-pointer hover:bg-[#FAFAFA] focus:bg-[#FAFAFA] focus:outline-none"
                          >
                            <td className="px-4 py-3">
                              <div
                                className="font-medium text-[#171717] max-w-[240px] truncate"
                                title={`${t.number} ${t.subject}`}
                              >
                                <span className="text-[#6E6E77] font-normal tabular-nums mr-1.5">
                                  {t.number}
                                </span>
                                {t.subject}
                              </div>
                              <div className="text-[11px] text-[#6E6E77] mt-0.5 tabular-nums">
                                {t.replies.length} replies
                                {t.service ? ` • ${t.service.name}` : ""}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#525252]">
                              <div>{t.requester || t.customer?.company || "—"}</div>
                              {t.requesterEmail && (
                                <div className="text-[11px] text-[#6E6E77]">{t.requesterEmail}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#525252]">{t.department?.name || "—"}</td>
                            <td className="px-4 py-3">
                              <Badge tone={statusTone(t.status?.name || "Open")}>
                                {t.status?.name || "Open"}
                              </Badge>
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={statusTone(t.priority?.name || "Medium")}>
                                {t.priority?.name || "Normal"}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-[#525252]">
                              {t.assignedTo?.name || "Unassigned"}
                            </td>
                            <td className="px-4 py-3 text-[#525252] tabular-nums">
                              {formatDate(t.updatedAt, true)}
                            </td>
                            <td
                              className="px-4 py-3 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                variant="ghost"
                                size="xs"
                                aria-label={`Delete ticket ${t.number}`}
                                title="Delete ticket"
                                onClick={() => deleteTicket(t.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={currentPage}
                    pageSize={PAGE_SIZE}
                    total={tickets.length}
                    onChange={setPage}
                  />
                </>
              )}
            </Card>
          </>
        ) : (
          /* Helpdesk Configuration Tab */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Departments */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717]">Departments</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "create_department", name: deptName, email: deptEmail },
                    () => {
                      setDeptName("");
                      setDeptEmail("");
                    }
                  );
                }}
                className="flex gap-2"
              >
                <Input
                  required
                  placeholder="Name"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                />
                <Input
                  placeholder="support@company.com"
                  value={deptEmail}
                  onChange={(e) => setDeptEmail(e.target.value)}
                />
                <Button type="submit" variant="primary">
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {departments.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <span className="font-medium text-[#171717]">{d.name}</span>
                      {d.email && <span className="ml-2 text-[#6E6E77]">{d.email}</span>}
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete department ${d.name}`}
                      onClick={() => deleteConfig("department", d.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {departments.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No departments yet.</p>
                )}
              </div>
            </Card>

            {/* Services */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717]">Services</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig({ action: "create_service", name: serviceName }, () =>
                    setServiceName("")
                  );
                }}
                className="flex gap-2"
              >
                <Input
                  required
                  placeholder="Service name"
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                />
                <Button type="submit" variant="primary">
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {services.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="font-medium text-[#171717]">{s.name}</span>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete service ${s.name}`}
                      onClick={() => deleteConfig("service", s.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {services.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No services yet.</p>
                )}
              </div>
            </Card>

            {/* Statuses */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717]">Statuses</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "create_status", name: statusName, color: statusColor },
                    () => setStatusName("")
                  );
                }}
                className="flex gap-2"
              >
                <Input
                  required
                  placeholder="Status name"
                  value={statusName}
                  onChange={(e) => setStatusName(e.target.value)}
                />
                <input
                  type="color"
                  value={statusColor}
                  onChange={(e) => setStatusColor(e.target.value)}
                  className="h-8 w-10 rounded border border-[#E8E8EC] bg-white p-0.5"
                />
                <Button type="submit" variant="primary">
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {statuses.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#171717]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: s.color || "#525252" }}
                      />
                      {s.name}
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete status ${s.name}`}
                      onClick={() => deleteConfig("status", s.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {statuses.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No statuses yet.</p>
                )}
              </div>
            </Card>

            {/* Priorities */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717]">Priorities</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "create_priority", name: prioName, color: prioColor },
                    () => setPrioName("")
                  );
                }}
                className="flex gap-2"
              >
                <Input
                  required
                  placeholder="Priority name"
                  value={prioName}
                  onChange={(e) => setPrioName(e.target.value)}
                />
                <input
                  type="color"
                  value={prioColor}
                  onChange={(e) => setPrioColor(e.target.value)}
                  className="h-8 w-10 rounded border border-[#E8E8EC] bg-white p-0.5"
                />
                <Button type="submit" variant="primary">
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {priorities.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#171717]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.color || "#525252" }}
                      />
                      {p.name}
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete priority ${p.name}`}
                      onClick={() => deleteConfig("priority", p.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {priorities.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No priorities yet.</p>
                )}
              </div>
            </Card>

            {/* Predefined Replies */}
            <Card className="p-4 space-y-3 lg:col-span-2">
              <h3 className="text-[13px] font-semibold text-[#171717]">Predefined Replies</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "create_predefined_reply", title: prTitle, body: prBody },
                    () => {
                      setPrTitle("");
                      setPrBody("");
                    }
                  );
                }}
                className="space-y-2"
              >
                <Input
                  required
                  placeholder="Reply template title"
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                />
                <Textarea
                  required
                  rows={2}
                  placeholder="Canned response body..."
                  value={prBody}
                  onChange={(e) => setPrBody(e.target.value)}
                />
                <Button type="submit" variant="primary">
                  Add Reply Template
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {predefinedReplies.map((r) => (
                  <div key={r.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-[#171717]">{r.title}</p>
                      <p className="text-[#6E6E77] mt-0.5 line-clamp-2">{r.body}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete predefined reply ${r.title}`}
                      onClick={() => deleteConfig("predefined_reply", r.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {predefinedReplies.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No predefined replies yet.</p>
                )}
              </div>
            </Card>

            {/* Spam Filters */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717] flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-[#525252]" /> Spam Filters
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "create_spam_filter", type: sfType, value: sfValue },
                    () => setSfValue("")
                  );
                }}
                className="flex gap-2"
              >
                <div className="w-32">
                  <Select value={sfType} onChange={(e) => setSfType(e.target.value)}>
                    <option value="sender">Sender</option>
                    <option value="subject">Subject</option>
                    <option value="phrase">Phrase</option>
                  </Select>
                </div>
                <Input
                  required
                  placeholder="Value to block"
                  value={sfValue}
                  onChange={(e) => setSfValue(e.target.value)}
                />
                <Button type="submit" variant="primary">
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC]">
                {spamFilters.map((f) => (
                  <div key={f.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{f.type}</Badge>
                      <span className="text-[#171717]">{f.value}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete spam filter ${f.value}`}
                      onClick={() => deleteConfig("spam_filter", f.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                ))}
                {spamFilters.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No spam filters configured.</p>
                )}
              </div>
            </Card>

            {/* Ticket Pipe Log */}
            <Card className="p-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#171717] flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[#525252]" /> Ticket Pipe Log
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  postConfig(
                    { action: "simulate_pipe", email: simEmail, subject: simSubject },
                    () => {
                      setSimEmail("");
                      setSimSubject("");
                    }
                  );
                }}
                className="flex gap-2"
              >
                <Input
                  required
                  placeholder="sender@domain.com"
                  value={simEmail}
                  onChange={(e) => setSimEmail(e.target.value)}
                />
                <Input
                  required
                  placeholder="Test email subject"
                  value={simSubject}
                  onChange={(e) => setSimSubject(e.target.value)}
                />
                <Button type="submit">Test Pipe</Button>
              </form>
              <div className="divide-y divide-[#E8E8EC] rounded-md border border-[#E8E8EC] max-h-60 overflow-y-auto">
                {pipeLogs.map((l) => (
                  <div key={l.id} className="flex items-start justify-between gap-2 px-3 py-2 text-xs">
                    <div>
                      <p className="font-medium text-[#171717]">{l.subject}</p>
                      <p className="text-[#6E6E77]">
                        {l.email} • <span className="tabular-nums">{formatDate(l.createdAt, true)}</span>
                      </p>
                      {l.message && <p className="text-[11px] text-[#6E6E77]">{l.message}</p>}
                    </div>
                    <Badge tone={statusTone(l.status)}>{l.status}</Badge>
                  </div>
                ))}
                {pipeLogs.length === 0 && (
                  <p className="p-3 text-xs text-[#6E6E77]">No email pipe activity yet.</p>
                )}
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Create Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Support Ticket"
        size="lg"
      >
        <form onSubmit={createTicket} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Subject" required className="sm:col-span-2">
              <Input
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Brief summary of the issue"
              />
            </Field>
            <Field label="Customer">
              <Select
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              >
                <option value="">No Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee">
              <Select
                value={form.assignedToId}
                onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Requester Name">
              <Input
                value={form.requester}
                onChange={(e) => setForm({ ...form, requester: e.target.value })}
              />
            </Field>
            <Field label="Requester Email">
              <Input
                type="email"
                value={form.requesterEmail}
                onChange={(e) => setForm({ ...form, requesterEmail: e.target.value })}
              />
            </Field>
            <Field label="Department">
              <Select
                value={form.departmentId}
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Service">
              <Select
                value={form.serviceId}
                onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
              >
                <option value="">Select service</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select
                value={form.statusId}
                onChange={(e) => setForm({ ...form, statusId: e.target.value })}
              >
                <option value="">Default</option>
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={form.priorityId}
                onChange={(e) => setForm({ ...form, priorityId: e.target.value })}
              >
                <option value="">Default</option>
                {priorities.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Message" required className="sm:col-span-2">
              <Textarea
                required
                rows={4}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Describe the customer request or issue..."
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Create Ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* Ticket Detail & Reply Modal */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicketId(null)}
        title={activeTicket ? `${activeTicket.number} — ${activeTicket.subject}` : "Ticket"}
        size="xl"
      >
        {activeTicket && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6E6E77]">
                  From{" "}
                  <strong className="text-[#171717]">
                    {activeTicket.requester || activeTicket.customer?.company || "Customer"}
                  </strong>
                  {activeTicket.requesterEmail && ` (${activeTicket.requesterEmail})`} •{" "}
                  <span className="tabular-nums">{formatDate(activeTicket.createdAt, true)}</span>
                </span>
                <Button size="xs" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
              </div>

              <Card className="p-4 bg-[#FAFAFA]">
                <p className="text-[13px] text-[#171717] whitespace-pre-wrap">
                  {activeTicket.message}
                </p>
              </Card>

              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {activeTicket.replies.map((r) => (
                  <Card
                    key={r.id}
                    className={`p-3 ${r.isStaff ? "border-[#E8E8EC] bg-white" : "bg-[#FAFAFA]"}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#6E6E77]">
                      <span className="font-medium text-[#171717]">
                        {r.authorName} {r.isStaff && <Badge tone="blue" className="ml-1">Staff</Badge>}
                      </span>
                      <span className="tabular-nums">{formatDate(r.createdAt, true)}</span>
                    </div>
                    <p className="mt-1.5 text-[13px] text-[#171717] whitespace-pre-wrap">
                      {r.message}
                    </p>
                  </Card>
                ))}
              </div>

              <form onSubmit={sendReply} className="space-y-2 pt-2 border-t border-[#E8E8EC]">
                {predefinedReplies.length > 0 && (
                  <Select
                    value={selectedPredef}
                    onChange={(e) => insertPredefined(e.target.value)}
                  >
                    <option value="">Insert predefined reply…</option>
                    {predefinedReplies.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </Select>
                )}
                <Textarea
                  required
                  rows={3}
                  placeholder="Write a reply to this ticket..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary">
                    <Send className="h-3.5 w-3.5" /> Send Reply
                  </Button>
                </div>
              </form>
            </div>

            <div className="space-y-3 rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-4 h-fit">
              <Field label="Status">
                <Select
                  value={activeTicket.statusId || ""}
                  onChange={(e) =>
                    updateTicket(activeTicket.id, { statusId: e.target.value || null })
                  }
                >
                  <option value="">No status</option>
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority">
                <Select
                  value={activeTicket.priorityId || ""}
                  onChange={(e) =>
                    updateTicket(activeTicket.id, { priorityId: e.target.value || null })
                  }
                >
                  <option value="">No priority</option>
                  {priorities.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Department">
                <Select
                  value={activeTicket.departmentId || ""}
                  onChange={(e) =>
                    updateTicket(activeTicket.id, { departmentId: e.target.value || null })
                  }
                >
                  <option value="">No department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Service">
                <Select
                  value={activeTicket.serviceId || ""}
                  onChange={(e) =>
                    updateTicket(activeTicket.id, { serviceId: e.target.value || null })
                  }
                >
                  <option value="">No service</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Assignee">
                <Select
                  value={activeTicket.assignedToId || ""}
                  onChange={(e) =>
                    updateTicket(activeTicket.id, { assignedToId: e.target.value || null })
                  }
                >
                  <option value="">Unassigned</option>
                  {staff.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
