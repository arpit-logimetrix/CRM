"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  CheckSquare,
  Plus,
  Search,
  Copy,
  Trash2,
  Play,
  Square,
  Clock,
  MessageSquare,
  ListChecks,
  LayoutGrid,
  List,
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
import { TableSkeleton, CardGridSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";
import { formatCurrency, formatDate, formatDuration } from "@/lib/format";

const PAGE_SIZE = 25;

const TASK_STATUSES = [
  "Not Started",
  "In Progress",
  "Testing",
  "Awaiting Feedback",
  "Complete",
];
const PRIORITIES = ["Low", "Medium", "High", "Urgent"];

interface StaffUser {
  id: string;
  name: string;
  email: string;
}

interface ProjectRef {
  id: string;
  name: string;
  milestones: { id: string; name: string }[];
}

interface ChecklistItem {
  id: string;
  taskId: string;
  description: string;
  completed: boolean;
  sortOrder: number;
}

interface ChecklistTemplate {
  id: string;
  name: string;
  itemsJson: string;
}

interface TaskComment {
  id: string;
  taskId: string;
  content: string;
  createdAt: string;
  user: StaffUser | null;
}

interface TaskFollower {
  id: string;
  userId: string;
  user: StaffUser;
}

interface TimesheetEntry {
  id: string;
  taskId: string;
  userId: string;
  startTime: string;
  endTime: string | null;
  note: string | null;
  task: {
    id: string;
    title: string;
    billable: boolean;
    hourlyRate: number;
    project: { id: string; name: string } | null;
  };
  user: StaffUser;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  billable: boolean;
  hourlyRate: number;
  isPublic: boolean;
  tags: string | null;
  projectId: string | null;
  project: { id: string; name: string } | null;
  milestoneId: string | null;
  milestone: { id: string; name: string } | null;
  assignedToId: string | null;
  assignedTo: StaffUser | null;
  startDate: string | null;
  dueDate: string | null;
  sortOrder: number;
  checklists: ChecklistItem[];
  comments: TaskComment[];
  followers: TaskFollower[];
  timesheets: TimesheetEntry[];
}

const emptyTaskForm = {
  title: "",
  description: "",
  status: "Not Started",
  priority: "Medium",
  projectId: "",
  milestoneId: "",
  assignedToId: "",
  billable: false,
  hourlyRate: "0",
  isPublic: false,
  startDate: "",
  dueDate: "",
  tags: "",
};

export default function TasksPage() {
  const toast = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<ProjectRef[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetEntry[]>([]);
  const [stats, setStats] = useState<{
    statusCounts: Record<string, number>;
    totalLoggedSeconds: number;
    billableSeconds: number;
    billableAmount: number;
    activeTimerCount: number;
  }>({
    statusCounts: {},
    totalLoggedSeconds: 0,
    billableSeconds: 0,
    billableAmount: 0,
    activeTimerCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(Date.now());

  const [mainTab, setMainTab] = useState<"tasks" | "timesheets">("tasks");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [taskForm, setTaskForm] = useState(emptyTaskForm);
  const [saving, setSaving] = useState(false);

  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [newChecklist, setNewChecklist] = useState("");
  const [templateToApply, setTemplateToApply] = useState("");
  const [newComment, setNewComment] = useState("");
  const [newFollowerId, setNewFollowerId] = useState("");

  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplItems, setTplItems] = useState("");

  const [timerTaskId, setTimerTaskId] = useState("");
  const [timerNote, setTimerNote] = useState("");
  const [manualTaskId, setManualTaskId] = useState("");
  const [manualStart, setManualStart] = useState(new Date().toISOString().slice(0, 16));
  const [manualMinutes, setManualMinutes] = useState("60");
  const [manualNote, setManualNote] = useState("");

  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (priorityFilter !== "all") params.set("priority", priorityFilter);
    if (projectFilter !== "all") params.set("projectId", projectFilter);
    if (q.trim()) params.set("q", q.trim());
    const res = await fetch(`/api/tasks?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setTasks(data.tasks || []);
      setProjects(data.projects || []);
      setStaff(data.staff || []);
      setTemplates(data.checklistTemplates || []);
      setTimesheets(data.timesheets || []);
      setStats(
        data.stats || {
          statusCounts: {},
          totalLoggedSeconds: 0,
          billableSeconds: 0,
          billableAmount: 0,
          activeTimerCount: 0,
        }
      );
    }
    setLoading(false);
  }, [statusFilter, priorityFilter, projectFilter, q]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, priorityFilter, projectFilter, q]);

  const totalPages = Math.max(1, Math.ceil(tasks.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedTasks = tasks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // Live tick for running timers
  useEffect(() => {
    const hasRunning = timesheets.some((ts) => !ts.endTime);
    if (!hasRunning) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timesheets]);

  const activeTask = tasks.find((t) => t.id === activeTaskId) || null;
  const formProject = projects.find((p) => p.id === taskForm.projectId);

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(taskForm),
      });
      if (res.ok) {
        toast.success("Task created.");
        setCreateOpen(false);
        setTaskForm(emptyTaskForm);
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to create task.");
      }
    } catch {
      toast.error("Network error while creating task.");
    } finally {
      setSaving(false);
    }
  }

  async function updateTask(id: string, patch: Record<string, unknown>) {
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      if (res.ok) {
        toast.success("Task updated.");
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to update task.");
      }
    } catch {
      toast.error("Network error while updating task.");
    }
  }

  async function cloneTask(id: string) {
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clone_task", id }),
      });
      if (res.ok) {
        toast.success("Task duplicated.");
        await load();
      } else {
        toast.error("Failed to duplicate task.");
      }
    } catch {
      toast.error("Network error while duplicating task.");
    }
  }

  async function deleteTask(id: string) {
    if (!confirm("Delete this task?")) return;
    try {
      const res = await fetch(`/api/tasks?type=task&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Task deleted.");
        if (activeTaskId === id) setActiveTaskId(null);
        setSelectedIds((prev) => prev.filter((x) => x !== id));
        await load();
      } else {
        toast.error("Failed to delete task.");
      }
    } catch {
      toast.error("Network error while deleting task.");
    }
  }

  async function applyBulk(deleteSelected = false) {
    if (selectedIds.length === 0) return;
    if (deleteSelected && !confirm(`Delete ${selectedIds.length} selected tasks?`)) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_update",
          ids: selectedIds,
          status: bulkStatus || undefined,
          priority: bulkPriority || undefined,
          deleteSelected,
        }),
      });
      if (res.ok) {
        toast.success(
          deleteSelected
            ? `Deleted ${selectedIds.length} tasks.`
            : `Updated ${selectedIds.length} tasks.`
        );
        setSelectedIds([]);
        setBulkStatus("");
        setBulkPriority("");
        await load();
      } else {
        toast.error("Bulk action failed.");
      }
    } catch {
      toast.error("Network error during bulk action.");
    }
  }

  async function addChecklistItem(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTask || !newChecklist.trim()) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_checklist",
          taskId: activeTask.id,
          description: newChecklist,
          sortOrder: activeTask.checklists.length,
        }),
      });
      if (res.ok) {
        setNewChecklist("");
        await load();
      } else {
        toast.error("Failed to add checklist item.");
      }
    } catch {
      toast.error("Network error while adding checklist item.");
    }
  }

  async function toggleChecklist(item: ChecklistItem) {
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_checklist",
          id: item.id,
          completed: !item.completed,
        }),
      });
      if (res.ok) {
        await load();
      } else {
        toast.error("Failed to update checklist item.");
      }
    } catch {
      toast.error("Network error while updating checklist.");
    }
  }

  async function deleteChecklist(id: string) {
    try {
      const res = await fetch(`/api/tasks?type=checklist&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        await load();
      } else {
        toast.error("Failed to delete checklist item.");
      }
    } catch {
      toast.error("Network error while deleting checklist item.");
    }
  }

  async function applyTemplate() {
    if (!activeTask || !templateToApply) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply_template",
          taskId: activeTask.id,
          templateId: templateToApply,
        }),
      });
      if (res.ok) {
        toast.success("Checklist template applied.");
        setTemplateToApply("");
        await load();
      } else {
        toast.error("Failed to apply template.");
      }
    } catch {
      toast.error("Network error while applying template.");
    }
  }

  async function createTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!tplName.trim()) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_template",
          name: tplName,
          items: tplItems,
        }),
      });
      if (res.ok) {
        toast.success("Template saved.");
        setTplName("");
        setTplItems("");
        setTplOpen(false);
        await load();
      } else {
        toast.error("Failed to save template.");
      }
    } catch {
      toast.error("Network error while saving template.");
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTask || !newComment.trim()) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_comment",
          taskId: activeTask.id,
          content: newComment,
        }),
      });
      if (res.ok) {
        toast.success("Comment posted.");
        setNewComment("");
        await load();
      } else {
        toast.error("Failed to post comment.");
      }
    } catch {
      toast.error("Network error while posting comment.");
    }
  }

  async function addFollower() {
    if (!activeTask || !newFollowerId) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_follower",
          taskId: activeTask.id,
          userId: newFollowerId,
        }),
      });
      if (res.ok) {
        toast.success("Follower added.");
        setNewFollowerId("");
        await load();
      } else {
        toast.error("Failed to add follower.");
      }
    } catch {
      toast.error("Network error while adding follower.");
    }
  }

  async function startTimer(taskId: string, note = "") {
    if (!taskId) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_timer", taskId, note }),
      });
      if (res.ok) {
        toast.success("Timer started.");
        setTimerNote("");
        await load();
      } else {
        toast.error("Failed to start timer.");
      }
    } catch {
      toast.error("Network error while starting timer.");
    }
  }

  async function stopTimer(id: string) {
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop_timer", id }),
      });
      if (res.ok) {
        toast.success("Timer stopped.");
        await load();
      } else {
        toast.error("Failed to stop timer.");
      }
    } catch {
      toast.error("Network error while stopping timer.");
    }
  }

  async function logManualTime(e: React.FormEvent) {
    e.preventDefault();
    if (!manualTaskId) return;
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_time",
          taskId: manualTaskId,
          startTime: manualStart,
          durationMinutes: Number(manualMinutes) || 60,
          note: manualNote,
        }),
      });
      if (res.ok) {
        toast.success("Time entry logged.");
        setManualNote("");
        await load();
      } else {
        toast.error("Failed to log time entry.");
      }
    } catch {
      toast.error("Network error while logging time.");
    }
  }

  async function deleteTimesheet(id: string) {
    try {
      const res = await fetch(`/api/tasks?type=timesheet&id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Timesheet entry deleted.");
        await load();
      } else {
        toast.error("Failed to delete timesheet entry.");
      }
    } catch {
      toast.error("Network error while deleting timesheet.");
    }
  }

  function handleDrop(targetStatus: string) {
    setDragOverStatus(null);
    if (!dragTaskId) return;
    const task = tasks.find((t) => t.id === dragTaskId);
    setDragTaskId(null);
    if (task && task.status !== targetStatus) {
      updateTask(task.id, { status: targetStatus });
    }
  }

  const checklistDone = activeTask
    ? activeTask.checklists.filter((c) => c.completed).length
    : 0;
  const checklistTotal = activeTask ? activeTask.checklists.length : 0;
  const checklistPct = checklistTotal ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const t = p.get("tab");
    if (t === "timesheets") {
      setMainTab("timesheets");
    } else if (t === "list" || t === "tasks") {
      setMainTab("tasks");
      setViewMode("list");
    } else if (t === "kanban") {
      setMainTab("tasks");
      setViewMode("kanban");
    }
    if (p.get("new") === "1") {
      setMainTab("tasks");
      setCreateOpen(true);
    }
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Tasks & Timesheets"
        subtitle="Track work across list, Kanban board, checklists, comments, and live timers"
        actions={
          <>
            <Tabs
              active={mainTab}
              onChange={(k) => setMainTab(k as "tasks" | "timesheets")}
              tabs={[
                { key: "tasks", label: "Tasks", count: tasks.length },
                { key: "timesheets", label: "Timesheets", count: timesheets.length },
              ]}
            />
            {mainTab === "tasks" && (
              <>
                <Button onClick={() => setTplOpen(true)}>
                  <ListChecks className="h-3.5 w-3.5" /> Templates
                </Button>
                <Button variant="primary" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> New Task
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="p-6 space-y-5">
        {mainTab === "tasks" ? (
          <>
            {/* Filters & View Switch */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
                  <Input
                    placeholder="Search tasks..."
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    className="pl-8"
                  />
                </div>
                <div className="w-40">
                  <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="all">All Statuses</option>
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="w-36">
                  <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                    <option value="all">All Priorities</option>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="w-44">
                  <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
                    <option value="all">All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {(statusFilter !== "all" || priorityFilter !== "all" || projectFilter !== "all" || q) && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setStatusFilter("all");
                      setPriorityFilter("all");
                      setProjectFilter("all");
                      setQ("");
                    }}
                  >
                    <X className="h-3.5 w-3.5" /> Clear
                  </Button>
                )}
              </div>
              <div className="inline-flex rounded-md border border-[#E8E8EC] bg-white p-0.5">
                <button
                  onClick={() => setViewMode("list")}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                    viewMode === "list"
                      ? "bg-[#171717] text-white"
                      : "text-[#525252] hover:text-[#171717]"
                  }`}
                >
                  <List className="h-3.5 w-3.5" /> List
                </button>
                <button
                  onClick={() => setViewMode("kanban")}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                    viewMode === "kanban"
                      ? "bg-[#171717] text-white"
                      : "text-[#525252] hover:text-[#171717]"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" /> Kanban
                </button>
              </div>
            </div>

            {/* Bulk Actions Bar */}
            {selectedIds.length > 0 && (
              <Card className="px-4 py-2.5 flex flex-wrap items-center gap-2 bg-[#FAFAFA]">
                <span className="text-xs font-medium text-[#171717] tabular-nums">
                  {selectedIds.length} selected
                </span>
                <div className="w-40">
                  <Select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)}>
                    <option value="">Set status…</option>
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="w-36">
                  <Select value={bulkPriority} onChange={(e) => setBulkPriority(e.target.value)}>
                    <option value="">Set priority…</option>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button size="xs" variant="primary" onClick={() => applyBulk(false)}>
                  Apply
                </Button>
                <Button size="xs" variant="danger" onClick={() => applyBulk(true)}>
                  Delete Selected
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setSelectedIds([])}>
                  Cancel
                </Button>
              </Card>
            )}

            {loading ? (
              viewMode === "kanban" ? (
                <CardGridSkeleton count={4} />
              ) : (
                <Card className="overflow-hidden">
                  <TableSkeleton rows={6} cols={8} />
                </Card>
              )
            ) : viewMode === "list" ? (
              <Card className="overflow-hidden">
                {tasks.length === 0 ? (
                  <EmptyState
                    icon={<CheckSquare className="h-5 w-5" />}
                    title="No tasks found"
                    description="Create a task to track checklists, comments, and billable time."
                    action={
                      <Button variant="primary" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-3.5 w-3.5" /> New Task
                      </Button>
                    }
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px]">
                        <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs font-medium text-[#525252]">
                          <tr>
                            <th className="w-9 px-3 py-2.5">
                              <input
                                type="checkbox"
                                aria-label="Select all tasks"
                                checked={tasks.length > 0 && selectedIds.length === tasks.length}
                                onChange={(e) =>
                                  setSelectedIds(e.target.checked ? tasks.map((t) => t.id) : [])
                                }
                              />
                            </th>
                            <th className="px-3 py-2.5">Task</th>
                            <th className="px-3 py-2.5">Status</th>
                            <th className="px-3 py-2.5">Priority</th>
                            <th className="px-3 py-2.5">Assignee</th>
                            <th className="px-3 py-2.5">Due Date</th>
                            <th className="px-3 py-2.5">Checklist</th>
                            <th className="px-3 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8E8EC]">
                          {pagedTasks.map((t) => {
                            const done = t.checklists.filter((c) => c.completed).length;
                            return (
                              <tr
                                key={t.id}
                                tabIndex={0}
                                onClick={() => setActiveTaskId(t.id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setActiveTaskId(t.id);
                                  }
                                }}
                                className="cursor-pointer hover:bg-[#FAFAFA] focus:bg-[#FAFAFA] focus:outline-none"
                              >
                                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${t.title}`}
                                    checked={selectedIds.includes(t.id)}
                                    onChange={(e) =>
                                      setSelectedIds((prev) =>
                                        e.target.checked
                                          ? [...prev, t.id]
                                          : prev.filter((id) => id !== t.id)
                                      )
                                    }
                                  />
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="font-medium text-[#171717] flex items-center gap-2">
                                    <span className="max-w-[240px] truncate" title={t.title}>
                                      {t.title}
                                    </span>
                                    {t.billable && (
                                      <Badge tone="green">Billable</Badge>
                                    )}
                                    {t.isPublic && (
                                      <Badge tone="blue">Public</Badge>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#6E6E77] mt-0.5 flex items-center gap-2">
                                    <span>{t.project?.name || "No project"}</span>
                                    {t.comments.length > 0 && (
                                      <span className="inline-flex items-center gap-0.5 tabular-nums">
                                        <MessageSquare className="h-3 w-3" /> {t.comments.length}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                                </td>
                                <td className="px-3 py-2.5">
                                  <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                                </td>
                                <td className="px-3 py-2.5 text-[#525252]">
                                  {t.assignedTo?.name || "Unassigned"}
                                </td>
                                <td className="px-3 py-2.5 text-[#525252] tabular-nums">
                                  {formatDate(t.dueDate)}
                                </td>
                                <td className="px-3 py-2.5 text-xs text-[#525252] tabular-nums">
                                  {t.checklists.length > 0 ? `${done}/${t.checklists.length}` : "—"}
                                </td>
                                <td
                                  className="px-3 py-2.5 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      variant="ghost"
                                      size="xs"
                                      aria-label={`Start timer for ${t.title}`}
                                      title="Start Timer"
                                      onClick={() => startTimer(t.id)}
                                    >
                                      <Play className="h-3.5 w-3.5 text-[#15803D]" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="xs"
                                      aria-label={`Copy ${t.title}`}
                                      title="Copy Task"
                                      onClick={() => cloneTask(t.id)}
                                    >
                                      <Copy className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="xs"
                                      aria-label={`Delete ${t.title}`}
                                      title="Delete Task"
                                      onClick={() => deleteTask(t.id)}
                                    >
                                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      page={currentPage}
                      pageSize={PAGE_SIZE}
                      total={tasks.length}
                      onChange={setPage}
                    />
                  </>
                )}
              </Card>
            ) : (
              /* Drag-and-drop Kanban Board */
              <div className="flex gap-3 overflow-x-auto pb-4 items-start">
                {TASK_STATUSES.map((colStatus) => {
                  const colTasks = tasks.filter((t) => t.status === colStatus);
                  const isOver = dragOverStatus === colStatus;
                  return (
                    <div
                      key={colStatus}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverStatus(colStatus);
                      }}
                      onDragLeave={() => setDragOverStatus(null)}
                      onDrop={() => handleDrop(colStatus)}
                      className={`w-72 shrink-0 rounded-lg border p-2.5 min-h-[320px] transition-colors ${
                        isOver
                          ? "border-[#171717] bg-[#F4F4F5]"
                          : "border-[#E8E8EC] bg-[#F9F9F9]"
                      }`}
                    >
                      <div className="flex items-center justify-between px-1 pb-2.5">
                        <span className="text-xs font-semibold text-[#171717]">{colStatus}</span>
                        <span className="text-[11px] text-[#6E6E77] tabular-nums">
                          {colTasks.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {colTasks.map((t) => (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={() => setDragTaskId(t.id)}
                            onClick={() => setActiveTaskId(t.id)}
                            className="cursor-pointer rounded-md border border-[#E8E8EC] bg-white p-3 hover:border-[#A3A3A3] transition-colors"
                          >
                            <p className="text-[13px] font-medium text-[#171717] leading-snug">
                              {t.title}
                            </p>
                            {t.project && (
                              <p className="text-[11px] text-[#6E6E77] mt-1">{t.project.name}</p>
                            )}
                            <div className="mt-2.5 flex items-center justify-between gap-1">
                              <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                              <span className="text-[11px] text-[#6E6E77] tabular-nums">
                                {formatDate(t.dueDate)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* Dedicated Timesheets Tab */
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card className="p-4">
                <p className="text-xs text-[#6E6E77]">Total Logged Time</p>
                <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
                  {formatDuration(stats.totalLoggedSeconds)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-[#6E6E77]">Billable Time</p>
                <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
                  {formatDuration(stats.billableSeconds)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-[#6E6E77]">Billable Value</p>
                <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
                  {formatCurrency(stats.billableAmount)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-[#6E6E77]">Active Timers</p>
                <p className="mt-1 text-xl font-semibold text-[#15803D] tabular-nums">
                  {stats.activeTimerCount}
                </p>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Live Timer Starter */}
              <Card className="p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-[#171717] flex items-center gap-1.5">
                  <Play className="h-3.5 w-3.5 text-[#15803D]" /> Start Live Timer
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select value={timerTaskId} onChange={(e) => setTimerTaskId(e.target.value)}>
                    <option value="">Select task…</option>
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                  <Input
                    placeholder="Optional note…"
                    value={timerNote}
                    onChange={(e) => setTimerNote(e.target.value)}
                  />
                </div>
                <Button
                  variant="primary"
                  disabled={!timerTaskId}
                  onClick={() => startTimer(timerTaskId, timerNote)}
                >
                  <Play className="h-3.5 w-3.5" /> Start Timer
                </Button>
              </Card>

              {/* Manual Time Entry */}
              <Card className="p-4 space-y-3">
                <h3 className="text-[13px] font-semibold text-[#171717] flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#525252]" /> Log Time Manually
                </h3>
                <form onSubmit={logManualTime} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Select
                    required
                    value={manualTaskId}
                    onChange={(e) => setManualTaskId(e.target.value)}
                  >
                    <option value="">Select task…</option>
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="datetime-local"
                    value={manualStart}
                    onChange={(e) => setManualStart(e.target.value)}
                  />
                  <Input
                    type="number"
                    min="1"
                    placeholder="Duration (mins)"
                    value={manualMinutes}
                    onChange={(e) => setManualMinutes(e.target.value)}
                  />
                  <Input
                    placeholder="Note"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                  />
                  <div className="sm:col-span-2">
                    <Button type="submit" variant="primary" disabled={!manualTaskId}>
                      Log Entry
                    </Button>
                  </div>
                </form>
              </Card>
            </div>

            {/* Timesheets Table */}
            <Card className="overflow-hidden">
              {timesheets.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title="No timesheets logged yet"
                  description="Start a live timer or log manual hours against any task."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs font-medium text-[#525252]">
                      <tr>
                        <th className="px-4 py-2.5">Task</th>
                        <th className="px-4 py-2.5">Staff</th>
                        <th className="px-4 py-2.5">Start</th>
                        <th className="px-4 py-2.5">End</th>
                        <th className="px-4 py-2.5">Duration</th>
                        <th className="px-4 py-2.5">Note</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E8EC]">
                      {timesheets.map((ts) => {
                        const isRunning = !ts.endTime;
                        const endMs = ts.endTime ? new Date(ts.endTime).getTime() : nowTick;
                        const secs = Math.max(
                          0,
                          Math.floor((endMs - new Date(ts.startTime).getTime()) / 1000)
                        );
                        return (
                          <tr key={ts.id} className="hover:bg-[#FAFAFA]">
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-[#171717] flex items-center gap-2">
                                {ts.task.title}
                                {ts.task.billable && <Badge tone="green">Billable</Badge>}
                              </div>
                              <div className="text-[11px] text-[#6E6E77]">
                                {ts.task.project?.name || "No project"}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-[#525252]">{ts.user.name}</td>
                            <td className="px-4 py-2.5 text-[#525252] tabular-nums">
                              {formatDate(ts.startTime, true)}
                            </td>
                            <td className="px-4 py-2.5 tabular-nums">
                              {isRunning ? (
                                <Badge tone="green">Running</Badge>
                              ) : (
                                <span className="text-[#525252]">{formatDate(ts.endTime, true)}</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-[#171717] tabular-nums">
                              {formatDuration(secs)}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-[#6E6E77]">{ts.note || "—"}</td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                {isRunning && (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => stopTimer(ts.id)}
                                  >
                                    <Square className="h-3 w-3 text-[#DC2626]" /> Stop
                                  </Button>
                                )}
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  aria-label="Delete timesheet"
                                  title="Delete timesheet"
                                  onClick={() => deleteTimesheet(ts.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Create Task Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Task"
        size="lg"
      >
        <form onSubmit={createTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Title" required className="sm:col-span-2">
              <Input
                required
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                placeholder="e.g. Finalize API authentication flow"
              />
            </Field>
            <Field label="Status">
              <Select
                value={taskForm.status}
                onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Project">
              <Select
                value={taskForm.projectId}
                onChange={(e) =>
                  setTaskForm({ ...taskForm, projectId: e.target.value, milestoneId: "" })
                }
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Milestone">
              <Select
                value={taskForm.milestoneId}
                onChange={(e) => setTaskForm({ ...taskForm, milestoneId: e.target.value })}
                disabled={!formProject}
              >
                <option value="">No milestone</option>
                {formProject?.milestones.map((ms) => (
                  <option key={ms.id} value={ms.id}>
                    {ms.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee">
              <Select
                value={taskForm.assignedToId}
                onChange={(e) => setTaskForm({ ...taskForm, assignedToId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Hourly Rate (INR)">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={taskForm.hourlyRate}
                onChange={(e) => setTaskForm({ ...taskForm, hourlyRate: e.target.value })}
              />
            </Field>
            <Field label="Start Date">
              <Input
                type="date"
                value={taskForm.startDate}
                onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })}
              />
            </Field>
            <Field label="Due Date">
              <Input
                type="date"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2 flex items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
                <input
                  type="checkbox"
                  checked={taskForm.billable}
                  onChange={(e) => setTaskForm({ ...taskForm, billable: e.target.checked })}
                />
                Billable Task
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
                <input
                  type="checkbox"
                  checked={taskForm.isPublic}
                  onChange={(e) => setTaskForm({ ...taskForm, isPublic: e.target.checked })}
                />
                Public (visible to all staff)
              </label>
            </div>
            <Field label="Description" className="sm:col-span-2">
              <Textarea
                rows={3}
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Create Task
            </Button>
          </div>
        </form>
      </Modal>

      {/* Checklist Template Modal */}
      <Modal
        open={tplOpen}
        onClose={() => setTplOpen(false)}
        title="Checklist Templates"
        size="md"
      >
        <div className="space-y-4">
          <form onSubmit={createTemplate} className="space-y-3 rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-3">
            <Field label="Template Name" required>
              <Input
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="e.g. QA Release Checklist"
              />
            </Field>
            <Field label="Items (one per line)" required>
              <Textarea
                required
                rows={4}
                value={tplItems}
                onChange={(e) => setTplItems(e.target.value)}
                placeholder={"Run unit tests\nVerify staging deploy\nNotify customer"}
              />
            </Field>
            <Button type="submit" variant="primary">
              Save Template
            </Button>
          </form>

          <div className="divide-y divide-[#E8E8EC] rounded-lg border border-[#E8E8EC]">
            {templates.length === 0 ? (
              <p className="p-4 text-xs text-[#6E6E77] text-center">No templates yet.</p>
            ) : (
              templates.map((tpl) => {
                let items: string[] = [];
                try {
                  items = JSON.parse(tpl.itemsJson);
                } catch {
                  items = [];
                }
                return (
                  <div key={tpl.id} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <p className="text-[13px] font-medium text-[#171717]">{tpl.name}</p>
                      <p className="text-[11px] text-[#6E6E77] tabular-nums">
                        {items.length} items
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={async () => {
                        await fetch(`/api/tasks?type=template&id=${tpl.id}`, { method: "DELETE" });
                        await load();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      {/* Task Detail Modal */}
      <Modal
        open={Boolean(activeTask)}
        onClose={() => setActiveTaskId(null)}
        title={activeTask?.title || "Task"}
        size="xl"
      >
        {activeTask && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left Main Column */}
            <div className="lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="xs" variant="secondary" onClick={() => startTimer(activeTask.id)}>
                  <Play className="h-3.5 w-3.5 text-[#15803D]" /> Start Timer
                </Button>
                <Button size="xs" variant="secondary" onClick={() => cloneTask(activeTask.id)}>
                  <Copy className="h-3.5 w-3.5" /> Copy Task
                </Button>
                <Button size="xs" variant="danger" onClick={() => deleteTask(activeTask.id)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>

              <Field label="Description">
                <Textarea
                  rows={3}
                  defaultValue={activeTask.description || ""}
                  onBlur={(e) => {
                    if (e.target.value !== (activeTask.description || "")) {
                      updateTask(activeTask.id, { description: e.target.value });
                    }
                  }}
                  placeholder="Add task details..."
                />
              </Field>

              {/* Checklist Section */}
              <div className="space-y-3 rounded-lg border border-[#E8E8EC] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13px] font-semibold text-[#171717]">
                    Checklist ({checklistDone}/{checklistTotal})
                  </h4>
                  <span className="text-xs text-[#6E6E77] tabular-nums">{checklistPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#171717] transition-all"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>

                <div className="space-y-1.5">
                  {activeTask.checklists.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-[#FAFAFA]"
                    >
                      <label className="flex items-center gap-2 text-[13px] cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() => toggleChecklist(item)}
                        />
                        <span
                          className={
                            item.completed ? "line-through text-[#A3A3A3]" : "text-[#171717]"
                          }
                        >
                          {item.description}
                        </span>
                      </label>
                      <button
                        aria-label={`Remove ${item.description}`}
                        onClick={() => deleteChecklist(item.id)}
                        className="text-[#A3A3A3] hover:text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={addChecklistItem} className="flex gap-2">
                  <Input
                    placeholder="Add checklist item…"
                    value={newChecklist}
                    onChange={(e) => setNewChecklist(e.target.value)}
                  />
                  <Button type="submit" size="sm">
                    Add
                  </Button>
                </form>

                {templates.length > 0 && (
                  <div className="flex items-center gap-2 pt-2 border-t border-[#E8E8EC]">
                    <Select
                      value={templateToApply}
                      onChange={(e) => setTemplateToApply(e.target.value)}
                    >
                      <option value="">Apply checklist template…</option>
                      {templates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                        </option>
                      ))}
                    </Select>
                    <Button size="sm" disabled={!templateToApply} onClick={applyTemplate}>
                      Apply
                    </Button>
                  </div>
                )}
              </div>

              {/* Comments Thread */}
              <div className="space-y-3 rounded-lg border border-[#E8E8EC] p-4">
                <h4 className="text-[13px] font-semibold text-[#171717]">
                  Comments ({activeTask.comments.length})
                </h4>
                <div className="space-y-2.5 max-h-60 overflow-y-auto">
                  {activeTask.comments.length === 0 ? (
                    <p className="text-xs text-[#6E6E77]">
                      No comments yet. Use @name to mention a teammate.
                    </p>
                  ) : (
                    activeTask.comments.map((c) => (
                      <div key={c.id} className="rounded-md bg-[#FAFAFA] border border-[#E8E8EC] p-2.5">
                        <div className="flex items-center justify-between text-[11px] text-[#6E6E77]">
                          <span className="font-medium text-[#171717]">
                            {c.user?.name || "Staff"}
                          </span>
                          <span className="tabular-nums">{formatDate(c.createdAt, true)}</span>
                        </div>
                        <p className="mt-1 text-[13px] text-[#171717] whitespace-pre-wrap">
                          {c.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={addComment} className="flex gap-2">
                  <Input
                    placeholder="Write a comment… (@name to notify)"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                  />
                  <Button type="submit" variant="primary">
                    Post
                  </Button>
                </form>
              </div>
            </div>

            {/* Right Sidebar Metadata */}
            <div className="space-y-3 rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-4 h-fit">
              <Field label="Status">
                <Select
                  value={activeTask.status}
                  onChange={(e) => updateTask(activeTask.id, { status: e.target.value })}
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority">
                <Select
                  value={activeTask.priority}
                  onChange={(e) => updateTask(activeTask.id, { priority: e.target.value })}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Assignee">
                <Select
                  value={activeTask.assignedToId || ""}
                  onChange={(e) => updateTask(activeTask.id, { assignedToId: e.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {staff.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Due Date">
                <Input
                  type="date"
                  value={activeTask.dueDate ? activeTask.dueDate.slice(0, 10) : ""}
                  onChange={(e) => updateTask(activeTask.id, { dueDate: e.target.value || null })}
                />
              </Field>
              <div className="flex flex-col gap-1.5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
                  <input
                    type="checkbox"
                    checked={activeTask.billable}
                    onChange={(e) => updateTask(activeTask.id, { billable: e.target.checked })}
                  />
                  Billable ({formatCurrency(activeTask.hourlyRate)}/hr)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
                  <input
                    type="checkbox"
                    checked={activeTask.isPublic}
                    onChange={(e) => updateTask(activeTask.id, { isPublic: e.target.checked })}
                  />
                  Public Task
                </label>
              </div>

              <div className="pt-3 border-t border-[#E8E8EC] space-y-2">
                <p className="text-xs font-medium text-[#525252]">
                  Followers ({activeTask.followers.length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {activeTask.followers.map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E8E8EC] px-2 py-0.5 text-[11px]"
                    >
                      {f.user.name}
                      <button
                        aria-label={`Remove follower ${f.user.name}`}
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/tasks?type=follower&id=${f.id}`, { method: "DELETE" });
                            if (res.ok) {
                              toast.success("Follower removed.");
                              await load();
                            } else {
                              toast.error("Failed to remove follower.");
                            }
                          } catch {
                            toast.error("Network error while removing follower.");
                          }
                        }}
                      >
                        <X className="h-3 w-3 text-[#6E6E77]" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <Select value={newFollowerId} onChange={(e) => setNewFollowerId(e.target.value)}>
                    <option value="">Add follower…</option>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                  <Button size="sm" disabled={!newFollowerId} onClick={addFollower}>
                    Add
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
