"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  FolderKanban,
  Plus,
  Search,
  Users,
  Flag,
  CheckSquare,
  Trash2,
  Pencil,
  Calendar,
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
import { formatCurrency, formatDate } from "@/lib/format";

const PAGE_SIZE = 25;

const STATUSES = ["Not Started", "In Progress", "On Hold", "Cancelled", "Finished"];
const BILLING_TYPES = ["Fixed Rate", "Project Hours", "Task Hours"];

interface StaffUser {
  id: string;
  name: string;
  email: string;
  jobTitle?: string | null;
}

interface CustomerRef {
  id: string;
  company: string;
}

interface ProjectMember {
  id: string;
  userId: string;
  role: string;
  user: StaffUser;
}

interface Milestone {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  dueDate: string | null;
  sortOrder: number;
  _count?: { tasks: number };
}

interface TaskSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  milestoneId: string | null;
  assignedTo: { id: string; name: string } | null;
}

interface Project {
  id: string;
  name: string;
  description: string | null;
  customerId: string | null;
  customer: CustomerRef | null;
  status: string;
  billingType: string;
  budget: number;
  progress: number;
  startDate: string;
  deadline: string | null;
  tags: string | null;
  members: ProjectMember[];
  milestones: Milestone[];
  tasks: TaskSummary[];
}

const emptyForm = {
  name: "",
  description: "",
  customerId: "",
  status: "In Progress",
  billingType: "Fixed Rate",
  budget: "0",
  progress: "0",
  startDate: new Date().toISOString().slice(0, 10),
  deadline: "",
  tags: "",
};

export default function ProjectsPage() {
  const toast = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<CustomerRef[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState("overview");

  const [msName, setMsName] = useState("");
  const [msDesc, setMsDesc] = useState("");
  const [msDue, setMsDue] = useState("");
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState("Member");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (customerFilter !== "all") params.set("customerId", customerFilter);
    if (q.trim()) params.set("q", q.trim());
    const res = await fetch(`/api/projects?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setProjects(data.projects || []);
      setCustomers(data.customers || []);
      setStaff(data.staff || []);
      setCounts(data.stats?.counts || {});
    }
    setLoading(false);
  }, [statusFilter, customerFilter, q]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, customerFilter, q]);

  const totalPages = Math.max(1, Math.ceil(projects.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedProjects = projects.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const selected = projects.find((p) => p.id === selectedId) || null;

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  }

  function openEdit(p: Project) {
    setEditing(p);
    setForm({
      name: p.name,
      description: p.description || "",
      customerId: p.customerId || "",
      status: p.status,
      billingType: p.billingType,
      budget: String(p.budget || 0),
      progress: String(p.progress || 0),
      startDate: p.startDate ? p.startDate.slice(0, 10) : "",
      deadline: p.deadline ? p.deadline.slice(0, 10) : "",
      tags: p.tags || "",
    });
    setFormOpen(true);
  }

  async function saveProject(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const method = editing ? "PATCH" : "POST";
      const payload = editing ? { ...form, id: editing.id } : form;
      const res = await fetch("/api/projects", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        toast.success(editing ? "Project updated." : "Project created.");
        setFormOpen(false);
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to save project.");
      }
    } catch {
      toast.error("Network error while saving project.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteProject(id: string) {
    if (!confirm("Delete this project and its milestones?")) return;
    try {
      const res = await fetch(`/api/projects?type=project&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Project deleted.");
        if (selectedId === id) setSelectedId(null);
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to delete project.");
      }
    } catch {
      toast.error("Network error while deleting project.");
    }
  }

  async function addMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !msName.trim()) return;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_milestone",
          projectId: selected.id,
          name: msName,
          description: msDesc,
          dueDate: msDue || null,
          sortOrder: selected.milestones.length,
        }),
      });
      if (res.ok) {
        toast.success("Milestone added.");
        setMsName("");
        setMsDesc("");
        setMsDue("");
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to add milestone.");
      }
    } catch {
      toast.error("Network error while adding milestone.");
    }
  }

  async function deleteMilestone(id: string) {
    try {
      const res = await fetch(`/api/projects?type=milestone&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Milestone deleted.");
        await load();
      } else {
        toast.error("Failed to delete milestone.");
      }
    } catch {
      toast.error("Network error while deleting milestone.");
    }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !memberUserId) return;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_member",
          projectId: selected.id,
          userId: memberUserId,
          role: memberRole,
        }),
      });
      if (res.ok) {
        toast.success("Team member assigned.");
        setMemberUserId("");
        setMemberRole("Member");
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to assign team member.");
      }
    } catch {
      toast.error("Network error while assigning member.");
    }
  }

  async function removeMember(id: string) {
    try {
      const res = await fetch(`/api/projects?type=member&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Team member removed.");
        await load();
      } else {
        toast.error("Failed to remove team member.");
      }
    } catch {
      toast.error("Network error while removing member.");
    }
  }

  async function updateProgress(project: Project, progress: number) {
    try {
      const res = await fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: project.id, progress }),
      });
      if (res.ok) {
        toast.success("Progress updated.");
        await load();
      } else {
        toast.error("Failed to update progress.");
      }
    } catch {
      toast.error("Network error while updating progress.");
    }
  }

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Projects"
        subtitle="Manage client engagements, milestones, budgets, and team assignments"
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            New Project
          </Button>
        }
      />

      <div className="p-6 space-y-5">
        {/* Status Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            onClick={() => setStatusFilter("all")}
            className={`text-left rounded-lg border bg-white p-3.5 transition-colors ${
              statusFilter === "all" ? "border-[#171717]" : "border-[#E8E8EC] hover:border-[#D4D4D4]"
            }`}
          >
            <p className="text-xs text-[#6E6E77]">All Projects</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
              {counts.total ?? projects.length}
            </p>
          </button>
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(statusFilter === s ? "all" : s)}
              className={`text-left rounded-lg border bg-white p-3.5 transition-colors ${
                statusFilter === s ? "border-[#171717]" : "border-[#E8E8EC] hover:border-[#D4D4D4]"
              }`}
            >
              <p className="text-xs text-[#6E6E77] truncate">{s}</p>
              <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
                {counts[s] ?? 0}
              </p>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
            <Input
              placeholder="Search projects..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="w-48">
            <Select value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)}>
              <option value="all">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company}
                </option>
              ))}
            </Select>
          </div>
          {(statusFilter !== "all" || customerFilter !== "all" || q) && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setStatusFilter("all");
                setCustomerFilter("all");
                setQ("");
              }}
            >
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        {/* Projects Table */}
        <Card className="overflow-hidden">
          {loading ? (
            <TableSkeleton rows={6} cols={8} />
          ) : projects.length === 0 ? (
            <EmptyState
              icon={<FolderKanban className="h-5 w-5" />}
              title="No projects found"
              description="Create your first project to organize milestones, tasks, and team members."
              action={
                <Button variant="primary" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" /> Create Project
                </Button>
              }
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs font-medium text-[#525252]">
                    <tr>
                      <th className="px-4 py-2.5">Project</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Progress</th>
                      <th className="px-4 py-2.5">Budget</th>
                      <th className="px-4 py-2.5">Deadline</th>
                      <th className="px-4 py-2.5">Team</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {pagedProjects.map((p) => (
                      <tr
                        key={p.id}
                        tabIndex={0}
                        onClick={() => {
                          setSelectedId(p.id);
                          setDetailTab("overview");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(p.id);
                            setDetailTab("overview");
                          }
                        }}
                        className="cursor-pointer hover:bg-[#FAFAFA] focus:bg-[#FAFAFA] focus:outline-none transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div
                            className="font-medium text-[#171717] max-w-[240px] truncate"
                            title={p.name}
                          >
                            {p.name}
                          </div>
                          <div className="text-[11px] text-[#6E6E77] flex items-center gap-2 mt-0.5 tabular-nums">
                            <span>{p.milestones.length} milestones</span>
                            <span>•</span>
                            <span>{p.tasks.length} tasks</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#525252] max-w-[200px] truncate" title={p.customer?.company || ""}>
                          {p.customer?.company || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                        </td>
                        <td className="px-4 py-3 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 rounded-full bg-[#F4F4F5] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#171717]"
                                style={{ width: `${Math.min(100, Math.max(0, p.progress))}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-[#525252] tabular-nums w-8 text-right">
                              {p.progress}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#171717] tabular-nums">
                          {formatCurrency(p.budget)}
                          <div className="text-[11px] text-[#6E6E77]">{p.billingType}</div>
                        </td>
                        <td className="px-4 py-3 text-[#525252] tabular-nums">
                          {formatDate(p.deadline)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex -space-x-1.5">
                            {p.members.slice(0, 3).map((m) => (
                              <span
                                key={m.id}
                                title={`${m.user.name} (${m.role})`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white bg-[#F4F4F5] text-[10px] font-medium text-[#171717]"
                              >
                                {m.user.name.slice(0, 2).toUpperCase()}
                              </span>
                            ))}
                            {p.members.length > 3 && (
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white bg-[#E8E8EC] text-[10px] font-medium text-[#525252]">
                                +{p.members.length - 3}
                              </span>
                            )}
                            {p.members.length === 0 && (
                              <span className="text-xs text-[#A3A3A3]">—</span>
                            )}
                          </div>
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              aria-label={`Edit ${p.name}`}
                              title="Edit project"
                              onClick={() => openEdit(p)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              aria-label={`Delete ${p.name}`}
                              title="Delete project"
                              onClick={() => deleteProject(p.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={currentPage}
                pageSize={PAGE_SIZE}
                total={projects.length}
                onChange={setPage}
              />
            </>
          )}
        </Card>
      </div>

      {/* Create / Edit Project Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Project" : "New Project"}
        size="lg"
      >
        <form onSubmit={saveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Project Name" required className="sm:col-span-2">
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Website Redesign Q1"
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
            <Field label="Status">
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Billing Type">
              <Select
                value={form.billingType}
                onChange={(e) => setForm({ ...form, billingType: e.target.value })}
              >
                {BILLING_TYPES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Budget (INR)">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
              />
            </Field>
            <Field label="Start Date">
              <Input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </Field>
            <Field label="Deadline">
              <Input
                type="date"
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              />
            </Field>
            <Field label="Progress (%)">
              <Input
                type="number"
                min="0"
                max="100"
                value={form.progress}
                onChange={(e) => setForm({ ...form, progress: e.target.value })}
              />
            </Field>
            <Field label="Tags">
              <Input
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                placeholder="web, retainer, priority"
              />
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Scope, deliverables, and key notes..."
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editing ? "Save Changes" : "Create Project"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Project Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected?.name || "Project Details"}
        size="xl"
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge tone={statusTone(selected.status)}>{selected.status}</Badge>
                {selected.customer && (
                  <span className="text-xs text-[#525252]">{selected.customer.company}</span>
                )}
                <span className="text-xs text-[#6E6E77] tabular-nums">
                  Budget: {formatCurrency(selected.budget)} ({selected.billingType})
                </span>
              </div>
              <Button size="xs" onClick={() => openEdit(selected)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            </div>

            <Tabs
              active={detailTab}
              onChange={setDetailTab}
              tabs={[
                { key: "overview", label: "Overview" },
                { key: "members", label: "Team Members", count: selected.members.length },
                { key: "milestones", label: "Milestones", count: selected.milestones.length },
                { key: "tasks", label: "Linked Tasks", count: selected.tasks.length },
              ]}
            />

            {detailTab === "overview" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Card className="p-3">
                    <p className="text-[11px] text-[#6E6E77]">Start Date</p>
                    <p className="text-sm font-medium text-[#171717] tabular-nums mt-0.5">
                      {formatDate(selected.startDate)}
                    </p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-[11px] text-[#6E6E77]">Deadline</p>
                    <p className="text-sm font-medium text-[#171717] tabular-nums mt-0.5">
                      {formatDate(selected.deadline)}
                    </p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-[11px] text-[#6E6E77]">Milestones</p>
                    <p className="text-sm font-medium text-[#171717] tabular-nums mt-0.5">
                      {selected.milestones.length}
                    </p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-[11px] text-[#6E6E77]">Tasks</p>
                    <p className="text-sm font-medium text-[#171717] tabular-nums mt-0.5">
                      {selected.tasks.filter((t) => t.status === "Complete").length} /{" "}
                      {selected.tasks.length} done
                    </p>
                  </Card>
                </div>

                <Card className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#525252]">Project Progress</span>
                    <span className="font-semibold text-[#171717] tabular-nums">
                      {selected.progress}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={selected.progress}
                    onChange={(e) => updateProgress(selected, Number(e.target.value))}
                    className="w-full accent-[#171717]"
                  />
                </Card>

                {selected.description && (
                  <Card className="p-4">
                    <p className="text-xs font-medium text-[#525252] mb-1">Description</p>
                    <p className="text-[13px] text-[#171717] whitespace-pre-wrap">
                      {selected.description}
                    </p>
                  </Card>
                )}
              </div>
            )}

            {detailTab === "members" && (
              <div className="space-y-4">
                <form
                  onSubmit={addMember}
                  className="flex flex-wrap items-end gap-2 rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-3"
                >
                  <Field label="Staff Member" className="flex-1 min-w-[180px]">
                    <Select
                      value={memberUserId}
                      onChange={(e) => setMemberUserId(e.target.value)}
                    >
                      <option value="">Select user…</option>
                      {staff.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Role" className="w-36">
                    <Select value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
                      <option value="Manager">Manager</option>
                      <option value="Lead">Lead</option>
                      <option value="Member">Member</option>
                      <option value="Viewer">Viewer</option>
                    </Select>
                  </Field>
                  <Button type="submit" variant="primary">
                    <Users className="h-3.5 w-3.5" /> Assign
                  </Button>
                </form>

                {selected.members.length === 0 ? (
                  <p className="text-xs text-[#6E6E77] py-6 text-center">No team members assigned yet.</p>
                ) : (
                  <div className="divide-y divide-[#E8E8EC] rounded-lg border border-[#E8E8EC]">
                    {selected.members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between px-4 py-2.5">
                        <div>
                          <p className="text-[13px] font-medium text-[#171717]">{m.user.name}</p>
                          <p className="text-xs text-[#6E6E77]">{m.user.email}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">{m.role}</Badge>
                          <Button
                            variant="ghost"
                            size="xs"
                            aria-label={`Remove ${m.user.name}`}
                            onClick={() => removeMember(m.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {detailTab === "milestones" && (
              <div className="space-y-4">
                <form
                  onSubmit={addMilestone}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-3"
                >
                  <Field label="Milestone Name" className="sm:col-span-2">
                    <Input
                      required
                      placeholder="e.g. Beta Launch"
                      value={msName}
                      onChange={(e) => setMsName(e.target.value)}
                    />
                  </Field>
                  <Field label="Due Date">
                    <Input
                      type="date"
                      value={msDue}
                      onChange={(e) => setMsDue(e.target.value)}
                    />
                  </Field>
                  <Button type="submit" variant="primary">
                    <Flag className="h-3.5 w-3.5" /> Add
                  </Button>
                  <Field label="Description" className="sm:col-span-4">
                    <Input
                      placeholder="Optional milestone notes"
                      value={msDesc}
                      onChange={(e) => setMsDesc(e.target.value)}
                    />
                  </Field>
                </form>

                {selected.milestones.length === 0 ? (
                  <p className="text-xs text-[#6E6E77] py-6 text-center">No milestones yet.</p>
                ) : (
                  <div className="divide-y divide-[#E8E8EC] rounded-lg border border-[#E8E8EC]">
                    {selected.milestones.map((ms) => (
                      <div key={ms.id} className="flex items-center justify-between px-4 py-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-[13px] font-medium text-[#171717]">{ms.name}</p>
                            <Badge tone="neutral">{ms._count?.tasks ?? 0} tasks</Badge>
                          </div>
                          {ms.description && (
                            <p className="text-xs text-[#6E6E77] mt-0.5">{ms.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-[#525252] flex items-center gap-1 tabular-nums">
                            <Calendar className="h-3.5 w-3.5 text-[#A3A3A3]" />
                            {formatDate(ms.dueDate)}
                          </span>
                          <Button
                            variant="ghost"
                            size="xs"
                            aria-label={`Delete milestone ${ms.name}`}
                            onClick={() => deleteMilestone(ms.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {detailTab === "tasks" && (
              <div className="space-y-3">
                {selected.tasks.length === 0 ? (
                  <EmptyState
                    icon={<CheckSquare className="h-5 w-5" />}
                    title="No linked tasks"
                    description="Create tasks on the Tasks page and link them to this project."
                  />
                ) : (
                  <div className="divide-y divide-[#E8E8EC] rounded-lg border border-[#E8E8EC]">
                    {selected.tasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between px-4 py-2.5">
                        <div>
                          <p className="text-[13px] font-medium text-[#171717]">{t.title}</p>
                          <p className="text-xs text-[#6E6E77]">
                            Assignee: {t.assignedTo?.name || "Unassigned"} • Due{" "}
                            <span className="tabular-nums">{formatDate(t.dueDate)}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                          <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
