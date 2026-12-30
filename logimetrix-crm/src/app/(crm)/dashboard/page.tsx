"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  GripVertical,
  Eye,
  EyeOff,
  RotateCcw,
  Plus,
  Trash2,
  Calendar,
  SlidersHorizontal,
  FileWarning,
  CheckSquare,
  Square,
} from "lucide-react";
import {
  Button,
  Card,
  Badge,
  statusTone,
  Input,
  PageHeader,
  Tabs,
  EmptyState,
} from "@/components/ui";
import { formatCurrency, formatCompactINR, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton, CardGridSkeleton } from "@/components/ui/Skeleton";

interface StatusStat {
  status: string;
  count: number;
  total: number;
  pct: number;
}

interface DashboardData {
  user: {
    name: string;
    dashboardPrefs: { order?: string[]; hidden?: string[] };
  };
  kpis: {
    invoicesAwaitingPayment: { count: number; total: number; amount: number; pct: number };
    convertedLeads: { count: number; total: number; amount: number; pct: number };
    projectsInProgress: { count: number; total: number; pct: number };
    tasksNotFinished: { count: number; total: number; pct: number };
  };
  finance: {
    invoices: StatusStat[];
    estimates: StatusStat[];
    proposals: StatusStat[];
    outstandingTotal: number;
    pastDueTotal: number;
    paidTotal: number;
  };
  weeklyPayments: { day: string; date: string; thisWeek: number; lastWeek: number }[];
  leadsOverview: { name: string; color: string; count: number; value: number }[];
  projectsByStatus: { name: string; count: number }[];
  ticketsByDepartment: { name: string; count: number }[];
  ticketsByStatus: { name: string; color: string; count: number }[];
  contractsExpiring: {
    id: string;
    subject: string;
    customer: string;
    value: number;
    endDate: string;
    daysLeft: number;
  }[];
  activityTabs: {
    myTasks: { id: string; title: string; status: string; priority: string; project: string | null; dueDate: string | null }[];
    myProjects: { id: string; name: string; status: string; progress: number; customer: string | null; deadline: string | null }[];
    myReminders: { id: string; description: string; entityType: string; remindAt: string; notified: boolean }[];
    tickets: { id: string; number: string; subject: string; status: string; priority: string; department: string | null }[];
    announcements: { id: string; name: string; message: string; createdAt: string }[];
    latestActivity: { id: string; action: string; module: string; description: string; userName: string; createdAt: string }[];
  };
  todos: { id: string; description: string; finished: boolean; createdAt: string }[];
  events: { id: string; title: string; color: string; startAt: string }[];
  cronHealth: {
    healthy: boolean;
    lastRunAt: string | null;
    hoursSince: number | null;
    status: string;
    message: string;
  };
}

const DEFAULT_ORDER = [
  "kpis",
  "finance",
  "weekly_payments",
  "leads_projects",
  "tickets",
  "contracts_expiring",
  "activity_tabs",
  "todos_agenda",
];

const WIDGET_LABELS: Record<string, string> = {
  kpis: "KPI Summary Cards",
  finance: "Finance Overview",
  weekly_payments: "Weekly Payment Records",
  leads_projects: "Leads & Projects Overview",
  tickets: "Tickets by Department & Status",
  contracts_expiring: "Contracts Expiring Soon (7d)",
  activity_tabs: "User Activity & Announcements",
  todos_agenda: "My To-Do Items & Agenda",
};

const PIE_COLORS = ["#171717", "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#A3A3A3"];

export default function DashboardPage() {
  const toast = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<string[]>(DEFAULT_ORDER);
  const [hidden, setHidden] = useState<string[]>([]);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [activityTab, setActivityTab] = useState("tasks");
  const [newTodo, setNewTodo] = useState("");
  const [todoBusy, setTodoBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      if (!res.ok) return;
      const json = (await res.json()) as DashboardData;
      setData(json);
      const savedOrder = json.user.dashboardPrefs?.order ?? [];
      const merged = [
        ...savedOrder.filter((k) => DEFAULT_ORDER.includes(k)),
        ...DEFAULT_ORDER.filter((k) => !savedOrder.includes(k)),
      ];
      setOrder(merged);
      setHidden(json.user.dashboardPrefs?.hidden ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const persistPrefs = async (nextOrder: string[], nextHidden: string[]) => {
    try {
      const res = await fetch("/api/dashboard", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: nextOrder, hidden: nextHidden }),
      });
      if (!res.ok) {
        toast.error("Failed to save dashboard layout");
      }
    } catch {
      toast.error("Failed to save dashboard layout");
    }
  };

  const toggleVisibility = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((h) => h !== key) : [...hidden, key];
    setHidden(next);
    persistPrefs(order, next);
  };

  const handleDrop = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const next = [...order];
    const fromIdx = next.indexOf(dragKey);
    const toIdx = next.indexOf(targetKey);
    if (fromIdx === -1 || toIdx === -1) return;
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, dragKey);
    setOrder(next);
    setDragKey(null);
    persistPrefs(next, hidden);
  };

  const resetDefaults = async () => {
    setOrder(DEFAULT_ORDER);
    setHidden([]);
    await persistPrefs(DEFAULT_ORDER, []);
    toast.success("Dashboard layout reset to defaults");
  };

  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    const desc = newTodo.trim();
    if (!desc) return;
    setTodoBusy(true);
    try {
      const res = await fetch("/api/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: desc }),
      });
      if (res.ok) {
        setNewTodo("");
        toast.success("To-do item added");
        await load();
        window.dispatchEvent(new Event("lmx:todos-changed"));
      } else {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Failed to add to-do item");
      }
    } catch {
      toast.error("Failed to add to-do item");
    } finally {
      setTodoBusy(false);
    }
  };

  const toggleTodo = async (id: string, finished: boolean) => {
    try {
      const res = await fetch("/api/todos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, finished: !finished }),
      });
      if (!res.ok) {
        toast.error("Failed to update to-do item");
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              todos: prev.todos.map((t) => (t.id === id ? { ...t, finished: !finished } : t)),
            }
          : prev
      );
      window.dispatchEvent(new Event("lmx:todos-changed"));
    } catch {
      toast.error("Failed to update to-do item");
    }
  };

  const deleteTodo = async (id: string) => {
    try {
      const res = await fetch(`/api/todos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Failed to delete to-do item");
        return;
      }
      setData((prev) =>
        prev ? { ...prev, todos: prev.todos.filter((t) => t.id !== id) } : prev
      );
      toast.success("To-do item deleted");
      window.dispatchEvent(new Event("lmx:todos-changed"));
    } catch {
      toast.error("Failed to delete to-do item");
    }
  };

  const renderWidget = (key: string) => {
    if (!data) return null;

    switch (key) {
      case "kpis": {
        const cards = [
          {
            label: "Invoices Awaiting Payment",
            value: `${data.kpis.invoicesAwaitingPayment.count} / ${data.kpis.invoicesAwaitingPayment.total}`,
            sub: formatCurrency(data.kpis.invoicesAwaitingPayment.amount, "INR"),
            pct: data.kpis.invoicesAwaitingPayment.pct,
            href: "/sales?tab=invoices",
            bar: "bg-[#B45309]",
          },
          {
            label: "Converted Leads",
            value: `${data.kpis.convertedLeads.count} / ${data.kpis.convertedLeads.total}`,
            sub: `${data.kpis.convertedLeads.pct}% conversion`,
            pct: data.kpis.convertedLeads.pct,
            href: "/leads",
            bar: "bg-[#15803D]",
          },
          {
            label: "Projects In Progress",
            value: `${data.kpis.projectsInProgress.count} / ${data.kpis.projectsInProgress.total}`,
            sub: `${data.kpis.projectsInProgress.pct}% active`,
            pct: data.kpis.projectsInProgress.pct,
            href: "/projects",
            bar: "bg-[#1D4ED8]",
          },
          {
            label: "Tasks Not Finished",
            value: `${data.kpis.tasksNotFinished.count} / ${data.kpis.tasksNotFinished.total}`,
            sub: `${data.kpis.tasksNotFinished.pct}% remaining`,
            pct: data.kpis.tasksNotFinished.pct,
            href: "/tasks",
            bar: "bg-[#171717]",
          },
        ];
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {cards.map((c) => (
              <Link key={c.label} href={c.href}>
                <Card className="p-4 hover:border-[#D4D4D4] transition-colors h-full">
                  <p className="text-xs font-medium text-[#6E6E77] truncate">{c.label}</p>
                  <p className="mt-2 text-[22px] font-semibold text-[#171717] tabular-nums truncate">
                    {c.value}
                  </p>
                  <div className="mt-3 h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${c.bar}`}
                      style={{ width: `${Math.min(100, c.pct)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#6E6E77] tabular-nums truncate" title={c.sub}>{c.sub}</p>
                </Card>
              </Link>
            ))}
          </div>
        );
      }

      case "finance":
        return (
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-[14px] font-semibold text-[#171717]">Finance Overview</h3>
              <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums min-w-0">
                <div className="truncate">
                  <span className="text-[#6E6E77]">Outstanding: </span>
                  <span className="font-semibold text-[#B45309]">
                    {formatCurrency(data.finance.outstandingTotal, "INR")}
                  </span>
                </div>
                <div className="truncate">
                  <span className="text-[#6E6E77]">Past Due: </span>
                  <span className="font-semibold text-[#B91C1C]">
                    {formatCurrency(data.finance.pastDueTotal, "INR")}
                  </span>
                </div>
                <div className="truncate">
                  <span className="text-[#6E6E77]">Paid: </span>
                  <span className="font-semibold text-[#15803D]">
                    {formatCurrency(data.finance.paidTotal, "INR")}
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                { title: "Invoices", rows: data.finance.invoices },
                { title: "Estimates", rows: data.finance.estimates },
                { title: "Proposals", rows: data.finance.proposals },
              ].map((col) => (
                <div key={col.title} className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#171717] border-b border-[#F0F0F0] pb-1.5">
                    {col.title}
                  </p>
                  {col.rows.length === 0 ? (
                    <p className="text-xs text-[#A3A3A3]">No records</p>
                  ) : (
                    col.rows.map((r) => (
                      <div key={r.status} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#525252]">
                            {r.status} ({r.count})
                          </span>
                          <span className="font-medium text-[#171717] tabular-nums">{r.pct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#171717]"
                            style={{ width: `${r.pct}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </Card>
        );

      case "weekly_payments":
        return (
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[14px] font-semibold text-[#171717]">Weekly Payment Records</h3>
                <p className="text-xs text-[#6E6E77]">This week vs last week (INR)</p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weeklyPayments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#6E6E77" }} />
                  <YAxis width={68} tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: "#6E6E77" }} />
                  <Tooltip
                    formatter={(val: number) => formatCurrency(val, "INR")}
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #E8E8EC",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="lastWeek" name="Last Week" fill="#D4D4D4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="thisWeek" name="This Week" fill="#171717" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        );

      case "leads_projects":
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#171717] mb-3">Leads Overview</h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.leadsOverview.filter((l) => l.count > 0)}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {data.leadsOverview
                        .filter((l) => l.count > 0)
                        .map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={entry.color || PIE_COLORS[idx % PIE_COLORS.length]}
                          />
                        ))}
                    </Pie>
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E8E8EC" }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#171717] mb-3">Projects by Status</h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.projectsByStatus}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {data.projectsByStatus.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E8E8EC" }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        );

      case "tickets":
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#171717] mb-3">
                Tickets by Department
              </h3>
              <div className="space-y-2.5">
                {data.ticketsByDepartment.length === 0 ? (
                  <p className="text-xs text-[#A3A3A3]">No departments configured</p>
                ) : (
                  data.ticketsByDepartment.map((d) => {
                    const max = Math.max(1, ...data.ticketsByDepartment.map((x) => x.count));
                    return (
                      <div key={d.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#525252]">{d.name}</span>
                          <span className="font-medium text-[#171717] tabular-nums">{d.count}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1D4ED8]"
                            style={{ width: `${Math.round((d.count / max) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#171717] mb-3">Tickets by Status</h3>
              <div className="space-y-2.5">
                {data.ticketsByStatus.length === 0 ? (
                  <p className="text-xs text-[#A3A3A3]">No statuses configured</p>
                ) : (
                  data.ticketsByStatus.map((s) => {
                    const max = Math.max(1, ...data.ticketsByStatus.map((x) => x.count));
                    return (
                      <div key={s.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#525252]">{s.name}</span>
                          <span className="font-medium text-[#171717] tabular-nums">{s.count}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.round((s.count / max) * 100)}%`,
                              backgroundColor: s.color || "#525252",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </div>
        );

      case "contracts_expiring":
        return (
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileWarning className="h-4 w-4 text-[#B45309]" />
                <h3 className="text-[14px] font-semibold text-[#171717]">
                  Contracts Expiring Within 7 Days
                </h3>
              </div>
              <Link href="/contracts" className="text-xs text-[#525252] hover:text-[#171717]">
                Manage contracts
              </Link>
            </div>
            {data.contractsExpiring.length === 0 ? (
              <p className="text-xs text-[#6E6E77]">No contracts expiring within 7 days.</p>
            ) : (
              <div className="divide-y divide-[#F0F0F0]">
                {data.contractsExpiring.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#171717]">{c.subject}</p>
                      <p className="text-[#6E6E77]">
                        {c.customer} · Ends {formatDate(c.endDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-[#171717] font-medium">
                        {formatCurrency(c.value, "INR")}
                      </span>
                      <Badge tone="amber">{c.daysLeft}d left</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      case "activity_tabs":
        return (
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-[14px] font-semibold text-[#171717]">Activity</h3>
              <Tabs
                active={activityTab}
                onChange={setActivityTab}
                tabs={[
                  { key: "tasks", label: "My Tasks", count: data.activityTabs.myTasks.length },
                  { key: "projects", label: "My Projects", count: data.activityTabs.myProjects.length },
                  { key: "reminders", label: "My Reminders", count: data.activityTabs.myReminders.length },
                  { key: "tickets", label: "Tickets", count: data.activityTabs.tickets.length },
                  { key: "announcements", label: "Announcements", count: data.activityTabs.announcements.length },
                  { key: "latest", label: "Latest Activity", count: data.activityTabs.latestActivity.length },
                ]}
              />
            </div>

            <div className="divide-y divide-[#F0F0F0] max-h-72 overflow-y-auto">
              {activityTab === "tasks" &&
                (data.activityTabs.myTasks.length ? (
                  data.activityTabs.myTasks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#171717] truncate">{t.title}</p>
                        <p className="text-[#6E6E77]">
                          {t.project || "General"} · Due {formatDate(t.dueDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                        <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No open tasks assigned to you.</p>
                ))}

              {activityTab === "projects" &&
                (data.activityTabs.myProjects.length ? (
                  data.activityTabs.myProjects.map((p) => (
                    <div key={p.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#171717] truncate">{p.name}</p>
                        <p className="text-[#6E6E77]">
                          {p.customer || "Internal"} · Deadline {formatDate(p.deadline)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums text-[#525252]">{p.progress}%</span>
                        <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No projects found.</p>
                ))}

              {activityTab === "reminders" &&
                (data.activityTabs.myReminders.length ? (
                  data.activityTabs.myReminders.map((r) => (
                    <div key={r.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#171717] truncate">{r.description}</p>
                        <p className="text-[#6E6E77]">
                          {r.entityType} · {formatDate(r.remindAt, true)}
                        </p>
                      </div>
                      <Badge tone={r.notified ? "neutral" : "amber"}>
                        {r.notified ? "Sent" : "Upcoming"}
                      </Badge>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No upcoming reminders.</p>
                ))}

              {activityTab === "tickets" &&
                (data.activityTabs.tickets.length ? (
                  data.activityTabs.tickets.map((t) => (
                    <div key={t.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#171717] truncate">
                          {t.number} — {t.subject}
                        </p>
                        <p className="text-[#6E6E77]">{t.department || "Support"}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                        <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No open tickets.</p>
                ))}

              {activityTab === "announcements" &&
                (data.activityTabs.announcements.length ? (
                  data.activityTabs.announcements.map((a) => (
                    <div key={a.id} className="py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#171717]">{a.name}</p>
                        <span className="text-[#A3A3A3] tabular-nums">{formatDate(a.createdAt)}</span>
                      </div>
                      <p className="text-[#525252]">{a.message}</p>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No announcements posted.</p>
                ))}

              {activityTab === "latest" &&
                (data.activityTabs.latestActivity.length ? (
                  data.activityTabs.latestActivity.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                      <div className="min-w-0">
                        <p className="text-[#171717] truncate">{a.description}</p>
                        <p className="text-[#6E6E77]">
                          {a.userName} · {a.module}
                        </p>
                      </div>
                      <span className="text-[#A3A3A3] tabular-nums shrink-0">
                        {formatDate(a.createdAt, true)}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-[#A3A3A3]">No recent activity.</p>
                ))}
            </div>
          </Card>
        );

      case "todos_agenda":
        return (
          <div id="todos" className="grid grid-cols-1 md:grid-cols-2 gap-4 scroll-mt-4">
            <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#171717] mb-3">My To-Do Items</h3>
              <form onSubmit={addTodo} className="flex items-center gap-2 mb-3">
                <Input
                  value={newTodo}
                  onChange={(e) => setNewTodo(e.target.value)}
                  placeholder="Add a personal to-do item…"
                />
                <Button type="submit" variant="primary" size="sm" loading={todoBusy}>
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </form>
              <div className="divide-y divide-[#F0F0F0] max-h-60 overflow-y-auto">
                {data.todos.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[#A3A3A3]">No to-do items yet.</p>
                ) : (
                  data.todos.map((t) => (
                    <div key={t.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <button
                        onClick={() => toggleTodo(t.id, t.finished)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        {t.finished ? (
                          <CheckSquare className="h-4 w-4 text-[#15803D] shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-[#A3A3A3] shrink-0" />
                        )}
                        <span
                          className={`truncate ${
                            t.finished ? "line-through text-[#A3A3A3]" : "text-[#171717]"
                          }`}
                        >
                          {t.description}
                        </span>
                      </button>
                      <button
                        onClick={() => deleteTodo(t.id)}
                        className="p-1 text-[#A3A3A3] hover:text-[#DC2626]"
                        aria-label="Delete todo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#6E6E77]" />
                  <h3 className="text-[14px] font-semibold text-[#171717]">Upcoming Agenda</h3>
                </div>
                <Link href="/utilities" className="text-xs text-[#525252] hover:text-[#171717]">
                  Calendar
                </Link>
              </div>
              {data.events.length === 0 ? (
                <EmptyState
                  icon={<Calendar className="h-4 w-4" />}
                  title="No events in the next 14 days"
                />
              ) : (
                <div className="divide-y divide-[#F0F0F0]">
                  {data.events.map((ev) => (
                    <div key={ev.id} className="flex items-center gap-3 py-2.5 text-xs">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ev.color || "#171717" }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#171717] truncate">{ev.title}</p>
                        <p className="text-[#6E6E77] tabular-nums">{formatDate(ev.startAt, true)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F8]">
      <PageHeader
        title="Dashboard"
        subtitle="Live operational metrics, finance health, and customizable widgets"
        actions={
          <>
            {editing && (
              <Button variant="ghost" size="sm" onClick={resetDefaults}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Defaults
              </Button>
            )}
            <Button
              variant={editing ? "primary" : "secondary"}
              size="sm"
              onClick={() => setEditing((v) => !v)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {editing ? "Done Customizing" : "Customize"}
            </Button>
          </>
        }
      />

      <main className="mx-auto max-w-7xl px-6 py-5 space-y-5">
        {/* Cron Job Health Banner (>48h check) */}
        {data && (
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
              data.cronHealth.healthy
                ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]"
                : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
            }`}
          >
            <div className="flex items-center gap-2">
              {data.cronHealth.healthy ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span className="font-medium">{data.cronHealth.message}</span>
            </div>
            {data.cronHealth.lastRunAt && (
              <span className="tabular-nums opacity-80">
                Last run: {formatDate(data.cronHealth.lastRunAt, true)}
              </span>
            )}
          </div>
        )}

        {/* Widget Visibility Panel when editing */}
        {editing && (
          <Card className="p-4 bg-white">
            <p className="text-xs font-medium text-[#525252] mb-2.5">
              Drag widgets to reorder or toggle visibility below. Changes save automatically.
            </p>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_ORDER.map((key) => {
                const isHidden = hidden.includes(key);
                return (
                  <button
                    key={key}
                    onClick={() => toggleVisibility(key)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isHidden
                        ? "border-[#E8E8EC] bg-[#F7F7F8] text-[#9B9BA3] line-through"
                        : "border-[#171717] bg-[#171717] text-white"
                    }`}
                  >
                    {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    {WIDGET_LABELS[key]}
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        {loading ? (
          <div className="space-y-5">
            <CardGridSkeleton count={4} />
            <Card className="p-2">
              <TableSkeleton rows={6} cols={4} />
            </Card>
          </div>
        ) : (
          <div className="space-y-5">
            {order
              .filter((key) => !hidden.includes(key))
              .map((key) => (
                <div
                  key={key}
                  draggable={editing}
                  onDragStart={() => setDragKey(key)}
                  onDragOver={(e) => {
                    if (editing) e.preventDefault();
                  }}
                  onDrop={() => handleDrop(key)}
                  className={editing ? "relative rounded-lg ring-1 ring-dashed ring-[#D4D4D4] p-1" : ""}
                >
                  {editing && (
                    <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[#6E6E77] cursor-move">
                      <span className="inline-flex items-center gap-1">
                        <GripVertical className="h-3.5 w-3.5" />
                        {WIDGET_LABELS[key]}
                      </span>
                      <button
                        onClick={() => toggleVisibility(key)}
                        className="hover:text-[#171717]"
                      >
                        Hide
                      </button>
                    </div>
                  )}
                  {renderWidget(key)}
                </div>
              ))}
          </div>
        )}
      </main>
    </div>
  );
}
