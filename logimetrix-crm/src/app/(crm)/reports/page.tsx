"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Button, Card, Input, PageHeader, Tabs, Badge, statusTone } from "@/components/ui";
import { CardGridSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatCompactINR, formatDate, downloadCsv } from "@/lib/format";
import { UrlParamSync } from "@/components/layout/UrlParamSync";

type ReportType = "sales" | "expenses" | "expenses_vs_income" | "leads" | "timesheets" | "kb";

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-[#6E6E77]">{label}</p>
      <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-[#6E6E77] tabular-nums">{sub}</p>}
    </Card>
  );
}

export default function ReportsPage() {
  const [reportType, setReportType] = useState<ReportType>("expenses_vs_income");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await fetch(`/api/reports?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load report.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load report.");
    } finally {
      setLoading(false);
    }
  }, [reportType, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  function applyPreset(preset: "month" | "90d" | "year" | "all") {
    const now = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === "all") {
      setFrom("");
      setTo("");
    } else if (preset === "month") {
      setFrom(fmt(new Date(now.getFullYear(), now.getMonth(), 1)));
      setTo(fmt(now));
    } else if (preset === "90d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 90);
      setFrom(fmt(start));
      setTo(fmt(now));
    } else if (preset === "year") {
      setFrom(`${now.getFullYear()}-01-01`);
      setTo(fmt(now));
    }
  }

  function handleExportCsv() {
    if (!data?.rows) return;
    if (reportType === "sales") {
      downloadCsv(
        "report-sales.csv",
        ["Invoice", "Customer", "Status", "Issue Date", "Due Date", "Total", "Paid", "Balance"],
        data.rows.map((r: Record<string, unknown>) => [
          r.number, r.customer, r.status, formatDate(r.issueDate as string), formatDate(r.dueDate as string), r.total, r.amountPaid, r.balance,
        ])
      );
    } else if (reportType === "expenses") {
      downloadCsv(
        "report-expenses.csv",
        ["Name", "Category", "Customer", "Date", "Payment Mode", "Billable", "Amount"],
        data.rows.map((r: Record<string, unknown>) => [
          r.name, r.category, r.customer, formatDate(r.expenseDate as string), r.paymentMode, r.billable ? "Yes" : "No", r.amount,
        ])
      );
    } else if (reportType === "expenses_vs_income") {
      downloadCsv(
        "report-expenses-vs-income.csv",
        ["Month", "Income Received", "Billed", "Expenses", "Net"],
        data.rows.map((r: Record<string, unknown>) => [r.month, r.income, r.billed, r.expenses, r.net])
      );
    } else if (reportType === "leads") {
      downloadCsv(
        "report-leads.csv",
        ["Name", "Company", "Status", "Source", "Assignee", "Value", "Converted", "Created"],
        data.rows.map((r: Record<string, unknown>) => [
          r.name, r.company, r.status, r.source, r.assignedTo, r.value, r.converted ? "Yes" : "No", formatDate(r.createdAt as string),
        ])
      );
    } else if (reportType === "timesheets") {
      downloadCsv(
        "report-timesheets.csv",
        ["Staff", "Task", "Project", "Start", "Hours", "Billable", "Amount"],
        data.rows.map((r: Record<string, unknown>) => [
          r.staff, r.task, r.project, formatDate(r.startTime as string, true), r.hours, r.billable ? "Yes" : "No", r.amount,
        ])
      );
    } else if (reportType === "kb") {
      downloadCsv(
        "report-kb-articles.csv",
        ["Title", "Category", "Published", "Views", "Helpful", "Not Helpful", "Updated"],
        data.rows.map((r: Record<string, unknown>) => [
          r.title, r.category, r.published ? "Yes" : "No", r.views, r.helpful, r.notHelpful, formatDate(r.updatedAt as string),
        ])
      );
    }
  }

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const t = p.get("type") || p.get("tab");
    if (t && ["sales", "expenses", "expenses_vs_income", "leads", "timesheets", "kb"].includes(t)) {
      setReportType(t as ReportType);
    }
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Reports"
        subtitle="Real-time CRM financial, pipeline, time tracking & knowledge base reports"
        actions={
          <div className="flex items-center gap-2 print:hidden">
            <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={!data?.rows?.length}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print PDF
            </Button>
          </div>
        }
      />

      <div className="px-6 py-5 space-y-5">
        {/* Tabs + Filters */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <Tabs
            active={reportType}
            onChange={(k) => setReportType(k as ReportType)}
            tabs={[
              { key: "sales", label: "Sales" },
              { key: "expenses", label: "Expenses" },
              { key: "expenses_vs_income", label: "Expenses vs Income" },
              { key: "leads", label: "Leads" },
              { key: "timesheets", label: "Timesheets" },
              { key: "kb", label: "KB Articles" },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" />
            <span className="text-xs text-[#6E6E77]">to</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" />
            <Button variant="ghost" size="xs" onClick={() => applyPreset("month")}>This Month</Button>
            <Button variant="ghost" size="xs" onClick={() => applyPreset("90d")}>90d</Button>
            <Button variant="ghost" size="xs" onClick={() => applyPreset("year")}>YTD</Button>
            <Button variant="ghost" size="xs" onClick={() => applyPreset("all")}>All</Button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="space-y-4">
            <CardGridSkeleton count={4} />
            <Card className="overflow-hidden">
              <TableSkeleton rows={6} cols={6} />
            </Card>
          </div>
        ) : (
          <div className="space-y-4">
            {/* SALES */}
            {reportType === "sales" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Invoices" value={data.summary.count} />
                  <StatCard label="Total Billed" value={formatCurrency(data.summary.totalBilled)} />
                  <StatCard label="Collected" value={formatCurrency(data.summary.totalPaid)} />
                  <StatCard
                    label="Pending Balance"
                    value={formatCurrency(data.summary.totalPending)}
                    sub={`${data.summary.overdueCount} overdue`}
                  />
                </div>
                {data.monthly?.length > 0 && (
                  <Card className="p-4">
                    <h3 className="mb-3 text-xs font-medium text-[#525252]">Monthly Sales</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.monthly}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                          <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                          <YAxis width={68} tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: "#6E6E77" }} />
                          <Tooltip formatter={(v) => formatCurrency(Number(v), "INR")} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="billed" name="Billed" fill="#171717" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="paid" name="Paid" fill="#16A34A" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Invoice</th>
                          <th className="px-4 py-2.5">Customer</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Issue Date</th>
                          <th className="px-4 py-2.5 text-right">Total</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                          <th className="px-4 py-2.5 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {data.rows.map((r: Record<string, unknown>) => (
                          <tr key={String(r.id)}>
                            <td className="px-4 py-2 font-medium text-[#171717]">{String(r.number)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.customer)}</td>
                            <td className="px-4 py-2">
                              <Badge tone={statusTone(String(r.status))}>{String(r.status)}</Badge>
                            </td>
                            <td className="px-4 py-2 text-[#6E6E77] tabular-nums">{formatDate(String(r.issueDate))}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.total), String(r.currency))}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.amountPaid), String(r.currency))}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.balance), String(r.currency))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}

            {/* EXPENSES */}
            {reportType === "expenses" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Expense Records" value={data.summary.count} />
                  <StatCard label="Total Expenses" value={formatCurrency(data.summary.totalAmount)} />
                  <StatCard label="Billable" value={formatCurrency(data.summary.billableTotal)} />
                  <StatCard label="Non-Billable" value={formatCurrency(data.summary.nonBillableTotal)} />
                </div>
                {data.byCategory?.length > 0 && (
                  <Card className="p-4">
                    <h3 className="mb-3 text-xs font-medium text-[#525252]">Expenses by Category</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.byCategory}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                          <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11, fill: "#6E6E77" }} />
                          <Tooltip formatter={(v) => formatCurrency(Number(v), "INR")} />
                          <Bar dataKey="total" name="Amount" fill="#DC2626" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Name</th>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-4 py-2.5">Customer</th>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Billable</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {data.rows.map((r: Record<string, unknown>) => (
                          <tr key={String(r.id)}>
                            <td className="px-4 py-2 font-medium text-[#171717]">{String(r.name)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.category)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.customer)}</td>
                            <td className="px-4 py-2 text-[#6E6E77] tabular-nums">{formatDate(String(r.expenseDate))}</td>
                            <td className="px-4 py-2">
                              <Badge tone={r.billable ? "green" : "neutral"}>{r.billable ? "Billable" : "Internal"}</Badge>
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.amount), String(r.currency))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}

            {/* EXPENSES VS INCOME */}
            {reportType === "expenses_vs_income" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Income Received" value={formatCurrency(data.summary.totalIncome)} />
                  <StatCard label="Total Expenses" value={formatCurrency(data.summary.totalExpenses)} />
                  <StatCard
                    label="Net Profit"
                    value={formatCurrency(data.summary.netProfit)}
                    sub={`Margin: ${data.summary.marginPct}%`}
                  />
                  <StatCard label="Total Billed" value={formatCurrency(data.summary.totalBilled)} />
                </div>
                <Card className="p-4">
                  <h3 className="mb-3 text-xs font-medium text-[#525252]">Monthly Expenses vs Income</h3>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.monthly || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis width={68} tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: "#6E6E77" }} />
                        <Tooltip formatter={(v) => formatCurrency(Number(v), "INR")} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="income" name="Income" fill="#171717" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill="#DC2626" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card className="overflow-hidden">
                  <table className="w-full text-left text-[12px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5">Month</th>
                        <th className="px-4 py-2.5 text-right">Income</th>
                        <th className="px-4 py-2.5 text-right">Billed</th>
                        <th className="px-4 py-2.5 text-right">Expenses</th>
                        <th className="px-4 py-2.5 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F0F0]">
                      {(data.monthly || []).map((r: Record<string, unknown>) => (
                        <tr key={String(r.month)}>
                          <td className="px-4 py-2 font-medium text-[#171717] tabular-nums">{String(r.month)}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.income))}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-[#6E6E77]">{formatCurrency(Number(r.billed))}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.expenses))}</td>
                          <td className="px-4 py-2 text-right font-medium tabular-nums">{formatCurrency(Number(r.net))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </>
            )}

            {/* LEADS */}
            {reportType === "leads" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Total Leads" value={data.summary.totalLeads} />
                  <StatCard label="Converted" value={data.summary.convertedCount} />
                  <StatCard label="Conversion Rate" value={`${data.summary.conversionRate}%`} />
                  <StatCard label="Pipeline Value" value={formatCurrency(data.summary.totalValue)} />
                </div>
                {data.byStatus?.length > 0 && (
                  <Card className="p-4">
                    <h3 className="mb-3 text-xs font-medium text-[#525252]">Leads by Status</h3>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.byStatus}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11, fill: "#6E6E77" }} />
                          <Tooltip formatter={(v) => formatCurrency(Number(v), "INR")} />
                          <Bar dataKey="count" name="Leads" fill="#171717" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Lead</th>
                          <th className="px-4 py-2.5">Company</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Source</th>
                          <th className="px-4 py-2.5">Assignee</th>
                          <th className="px-4 py-2.5 text-right">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {data.rows.map((r: Record<string, unknown>) => (
                          <tr key={String(r.id)}>
                            <td className="px-4 py-2 font-medium text-[#171717]">{String(r.name)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.company)}</td>
                            <td className="px-4 py-2">
                              <Badge tone={statusTone(String(r.status))}>{String(r.status)}</Badge>
                            </td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.source)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.assignedTo)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.value))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}

            {/* TIMESHEETS */}
            {reportType === "timesheets" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Time Entries" value={data.summary.entries} />
                  <StatCard label="Total Hours" value={`${data.summary.totalHours} h`} />
                  <StatCard label="Billable Hours" value={`${data.summary.billableHours} h`} />
                  <StatCard label="Billable Value" value={formatCurrency(data.summary.billableAmount)} />
                </div>
                {data.byStaff?.length > 0 && (
                  <Card className="p-4">
                    <h3 className="mb-3 text-xs font-medium text-[#525252]">Hours by Staff</h3>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.byStaff}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11, fill: "#6E6E77" }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="hours" name="Total hrs" fill="#171717" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="billableHours" name="Billable hrs" fill="#2563EB" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Staff</th>
                          <th className="px-4 py-2.5">Task</th>
                          <th className="px-4 py-2.5">Project</th>
                          <th className="px-4 py-2.5">Start</th>
                          <th className="px-4 py-2.5 text-right">Hours</th>
                          <th className="px-4 py-2.5 text-right">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {data.rows.map((r: Record<string, unknown>) => (
                          <tr key={String(r.id)}>
                            <td className="px-4 py-2 font-medium text-[#171717]">{String(r.staff)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.task)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.project)}</td>
                            <td className="px-4 py-2 text-[#6E6E77] tabular-nums">{formatDate(String(r.startTime), true)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{Number(r.hours).toFixed(2)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(Number(r.amount))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}

            {/* KB ARTICLES */}
            {reportType === "kb" && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Total Articles" value={data.summary.totalArticles} sub={`${data.summary.publishedCount} published`} />
                  <StatCard label="Total Views" value={data.summary.totalViews} />
                  <StatCard label="Helpful Votes" value={data.summary.totalHelpful} />
                  <StatCard label="Not Helpful" value={data.summary.totalNotHelpful} />
                </div>
                {data.byCategory?.length > 0 && (
                  <Card className="p-4">
                    <h3 className="mb-3 text-xs font-medium text-[#525252]">Views by Category</h3>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.byCategory}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                          <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11, fill: "#6E6E77" }} />
                          <Tooltip />
                          <Bar dataKey="views" name="Views" fill="#171717" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Title</th>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Views</th>
                          <th className="px-4 py-2.5 text-right">Helpful</th>
                          <th className="px-4 py-2.5">Updated</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {data.rows.map((r: Record<string, unknown>) => (
                          <tr key={String(r.id)}>
                            <td className="px-4 py-2 font-medium text-[#171717]">{String(r.title)}</td>
                            <td className="px-4 py-2 text-[#525252]">{String(r.category)}</td>
                            <td className="px-4 py-2">
                              <Badge tone={r.published ? "green" : "neutral"}>
                                {r.published ? "Published" : "Draft"}
                              </Badge>
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums">{String(r.views)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{String(r.helpful)}</td>
                            <td className="px-4 py-2 text-[#6E6E77] tabular-nums">{formatDate(String(r.updatedAt))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
