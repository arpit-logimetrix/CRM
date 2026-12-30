"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ArrowRight,
  SlidersHorizontal,
  Sparkles,
  FileWarning,
  Users,
  TrendingUp,
  RotateCcw,
} from "lucide-react";
import {
  Button,
  Card,
  Badge,
  EmptyState,
  PageHeader,
  Tabs,
  Select,
} from "@/components/ui";
import { formatCurrency, formatDate } from "@/lib/format";
import { TableSkeleton } from "@/components/ui/Skeleton";

interface BriefItem {
  id: string;
  kind: string;
  title: string;
  detail: string;
  href: string;
  tone: "neutral" | "blue" | "green" | "amber" | "red" | "purple";
}

interface HomeData {
  user: {
    id: string;
    name: string;
    email: string;
    roleName: string | null;
    isAdmin: boolean;
    dashboardPrefs: { order?: string[]; hidden?: string[] };
  };
  greeting: string;
  homeBrief: {
    team: BriefItem[];
    forYou: BriefItem[];
  };
  teamWorkload: {
    id: string;
    name: string;
    jobTitle: string | null;
    openLeads: number;
    openTasks: number;
    openTickets: number;
    wonValue: number;
    totalLoad: number;
  }[];
  wonByTeam: {
    period: string;
    totalWon: number;
    dealCount: number;
    topReps: { id: string; name: string; wonValue: number }[];
    recentWins: { id: string; name: string; value: number; owner: string; date: string }[];
  };
  contractsExpiring: {
    id: string;
    subject: string;
    customer: string;
    value: number;
    endDate: string;
    daysLeft: number;
  }[];
  kpis: {
    invoicesAwaitingPayment: { count: number; amount: number };
    convertedLeads: { count: number; total: number };
  };
}

const PERIODS = [
  { value: "this_month", label: "This month" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
];

export default function HomePage() {
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("this_month");
  const [briefTab, setBriefTab] = useState("team");
  const [editing, setEditing] = useState(false);
  const [hiddenWidgets, setHiddenWidgets] = useState<string[]>([]);

  const load = useCallback(async (p: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?period=${encodeURIComponent(p)}`);
      if (!res.ok) return;
      const json = (await res.json()) as HomeData;
      setData(json);
      setHiddenWidgets(json.user.dashboardPrefs?.hidden ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(period);
  }, [period, load]);

  const toggleHomeWidget = async (key: string) => {
    const next = hiddenWidgets.includes(key)
      ? hiddenWidgets.filter((h) => h !== key)
      : [...hiddenWidgets, key];
    setHiddenWidgets(next);
    await fetch("/api/dashboard", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order: data?.user.dashboardPrefs?.order ?? [],
        hidden: next,
      }),
    });
  };

  const firstName = data?.user.name?.split(" ")[0] || "there";
  const activeBrief =
    briefTab === "team" ? data?.homeBrief.team ?? [] : data?.homeBrief.forYou ?? [];
  const maxLoad = Math.max(1, ...(data?.teamWorkload.map((w) => w.totalLoad) ?? [1]));

  return (
    <div className="min-h-screen bg-[#F7F7F8]">
      <PageHeader
        title="Home"
        actions={
          <Button
            variant={editing ? "primary" : "secondary"}
            size="sm"
            onClick={() => setEditing((v) => !v)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editing ? "Done" : "Edit"}
          </Button>
        }
      />

      <main className="mx-auto max-w-5xl px-6 py-8 space-y-6">
        {/* Greeting */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-semibold tracking-tight text-[#171717]">
              {data?.greeting || "Good afternoon"}, {firstName}
            </h2>
            <p className="mt-1 text-[13px] text-[#6E6E77]">
              Here is a calm summary of what needs attention across your leads, deals, and team.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525252] hover:text-[#171717]"
          >
            Open Management Dashboard
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {editing && (
          <Card className="p-4 bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-[#525252]">Toggle Home cards:</span>
              {[
                { key: "home_brief", label: "Today's brief" },
                { key: "home_workload", label: "Team workload" },
                { key: "home_won", label: "Won by your team" },
                { key: "home_contracts", label: "Contracts expiring" },
              ].map((w) => {
                const isHidden = hiddenWidgets.includes(w.key);
                return (
                  <button
                    key={w.key}
                    onClick={() => toggleHomeWidget(w.key)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isHidden
                        ? "border-[#E8E8EC] bg-white text-[#9B9BA3] line-through"
                        : "border-[#171717] bg-[#171717] text-white"
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
            <Button
              variant="ghost"
              size="xs"
              onClick={async () => {
                setHiddenWidgets([]);
                await fetch("/api/dashboard", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ order: [], hidden: [] }),
                });
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          </Card>
        )}

        {/* Today's brief on Leads & Deals */}
        {!hiddenWidgets.includes("home_brief") && (
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[14px] font-semibold text-[#171717]">
                  Today&apos;s brief on Leads &amp; Deals
                </h3>
                <p className="text-xs text-[#6E6E77]">
                  Actionable follow-ups, overdue items, and expiring commitments
                </p>
              </div>
              <Tabs
                active={briefTab}
                onChange={setBriefTab}
                tabs={[
                  { key: "team", label: "Team", count: data?.homeBrief.team.length ?? 0 },
                  { key: "forYou", label: "For you", count: data?.homeBrief.forYou.length ?? 0 },
                ]}
              />
            </div>

            {loading ? (
              <TableSkeleton rows={4} cols={3} />
            ) : activeBrief.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5 text-[#15803D]" />}
                title="You're all caught up"
                description={
                  briefTab === "team"
                    ? "No unassigned leads, overdue invoices, urgent tickets, or expiring contracts need attention right now."
                    : "No overdue tasks or pending reminders assigned to you right now."
                }
              />
            ) : (
              <div className="divide-y divide-[#E8E8EC] border-t border-[#E8E8EC]">
                {activeBrief.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="flex items-center justify-between gap-4 py-3 hover:bg-[#FAFAFA] -mx-2 px-2 rounded-md transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Badge tone={item.tone}>{item.kind}</Badge>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#171717] truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#6E6E77] truncate">{item.detail}</p>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[#A3A3A3] shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Team workload + Won by your team */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {!hiddenWidgets.includes("home_workload") && (
            <Card className="p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#6E6E77]" />
                  <h3 className="text-[14px] font-semibold text-[#171717]">Team workload</h3>
                </div>
                <Select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="w-32 h-7 text-xs"
                >
                  {PERIODS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </div>

              {loading ? (
                <TableSkeleton rows={4} cols={2} />
              ) : !data?.teamWorkload.length ? (
                <EmptyState icon={<Users className="h-4 w-4" />} title="No active staff found" />
              ) : (
                <div className="space-y-3">
                  {data.teamWorkload.map((member) => (
                    <div key={member.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#171717] truncate">{member.name}</span>
                        <span className="text-[#6E6E77] tabular-nums shrink-0 ml-2">
                          {member.openLeads}L · {member.openTasks}T · {member.openTickets}H
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#171717] transition-all"
                          style={{ width: `${Math.round((member.totalLoad / maxLoad) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <p className="pt-2 text-[11px] text-[#A3A3A3]">
                    L = Open leads · T = Active tasks · H = Open helpdesk tickets
                  </p>
                </div>
              )}
            </Card>
          )}

          {!hiddenWidgets.includes("home_won") && (
            <Card className="p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#6E6E77]" />
                  <h3 className="text-[14px] font-semibold text-[#171717]">Won by your team</h3>
                </div>
                <span className="text-xs text-[#6E6E77]">
                  {PERIODS.find((p) => p.value === period)?.label}
                </span>
              </div>

              {loading ? (
                <TableSkeleton rows={3} cols={2} />
              ) : (
                <>
                  <div className="pb-4 border-b border-[#E8E8EC]">
                    <p className="text-[28px] font-semibold tracking-tight text-[#171717] tabular-nums truncate">
                      {formatCurrency(data?.wonByTeam.totalWon ?? 0, "INR")}
                    </p>
                    <p className="text-xs text-[#6E6E77] mt-0.5 tabular-nums">
                      {data?.wonByTeam.dealCount ?? 0} won deal
                      {(data?.wonByTeam.dealCount ?? 0) === 1 ? "" : "s"} in selected period
                    </p>
                  </div>

                  <div className="pt-3 space-y-2.5 flex-1">
                    {data?.wonByTeam.recentWins.length ? (
                      data.wonByTeam.recentWins.map((win) => (
                        <div
                          key={win.id}
                          className="flex items-center justify-between text-xs gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#171717] truncate">{win.name}</p>
                            <p className="text-[#6E6E77] truncate">
                              {win.owner} · {formatDate(win.date)}
                            </p>
                          </div>
                          <span className="font-medium text-[#15803D] tabular-nums shrink-0">
                            {formatCurrency(win.value, "INR")}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-[#6E6E77] py-4">
                        No converted leads recorded for this period yet.
                      </p>
                    )}
                  </div>
                </>
              )}
            </Card>
          )}
        </div>

        {/* Bottom row: Contracts expiring soon + AI tip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {!hiddenWidgets.includes("home_contracts") && (
            <Card className="p-5 md:col-span-2">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <FileWarning className="h-4 w-4 text-[#B45309]" />
                  <h3 className="text-[14px] font-semibold text-[#171717]">
                    Contracts expiring soon
                  </h3>
                </div>
                <Link href="/contracts" className="text-xs text-[#525252] hover:text-[#171717]">
                  View all
                </Link>
              </div>
              {data?.contractsExpiring.length ? (
                <div className="divide-y divide-[#E8E8EC]">
                  {data.contractsExpiring.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#171717] truncate">{c.subject}</p>
                        <p className="text-[#6E6E77] truncate">
                          {c.customer} · Ends {formatDate(c.endDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums text-[#525252]">
                          {formatCurrency(c.value, "INR")}
                        </span>
                        <Badge tone="amber">{c.daysLeft}d left</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6E6E77] py-4">
                  No contracts expiring within the next 7 days.
                </p>
              )}
            </Card>
          )}

          <Card className="p-5 bg-[#FAFAFA] flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#525252] mb-2">
                <Sparkles className="h-3.5 w-3.5" />
                Workspace tip
              </div>
              <p className="text-[13px] font-medium text-[#171717]">
                {data && data.kpis.invoicesAwaitingPayment.count > 0
                  ? `${data.kpis.invoicesAwaitingPayment.count} invoices awaiting payment (${formatCurrency(data.kpis.invoicesAwaitingPayment.amount, "INR")}).`
                  : "All invoices are settled."}
              </p>
              <p className="mt-1.5 text-xs text-[#6E6E77]">
                Use the Kanban board in Leads to drag deals through stages and convert qualified leads in one click.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Link href="/leads">
                <Button variant="primary" size="xs">
                  Go to Leads
                </Button>
              </Link>
              <Link href="/customers">
                <Button variant="secondary" size="xs">
                  Customers
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
