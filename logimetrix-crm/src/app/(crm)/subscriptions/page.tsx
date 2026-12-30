"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import Link from "next/link";
import { Plus, Search, Repeat, Pencil, Trash2, Download } from "lucide-react";
import {
  Button,
  Input,
  Textarea,
  Select,
  Field,
  Card,
  Badge,
  statusTone,
  Modal,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import { formatCurrency, formatDate, downloadCsv } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

interface SubscriptionRecord {
  id: string;
  name: string;
  customerId?: string | null;
  customer?: { id: string; company: string } | null;
  planName: string;
  amount: number;
  currency: string;
  interval: string;
  status: string;
  nextBilling?: string | null;
  description?: string | null;
}

interface CustomerOption {
  id: string;
  company: string;
  currency?: string;
}

const STATUSES = ["Active", "Paused", "Cancelled", "Incomplete", "Future"];
const INTERVALS = ["weekly", "monthly", "quarterly", "yearly"];
const PAGE_SIZE = 25;

export default function SubscriptionsPage() {
  const toast = useToast();
  const [rows, setRows] = useState<SubscriptionRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, activeCount: 0, mrr: 0 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [intervalFilter, setIntervalFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    customerId: "",
    planName: "",
    amount: "",
    currency: "INR",
    interval: "monthly",
    status: "Active",
    nextBilling: "",
    description: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (intervalFilter) params.set("interval", intervalFilter);
      const res = await fetch(`/api/subscriptions?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load subscriptions.");
      setRows(json.data || []);
      setCustomers(json.customers || []);
      if (json.summary) setSummary(json.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load subscriptions.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, intervalFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, intervalFilter]);

  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      name: "",
      customerId: customers[0]?.id || "",
      planName: "",
      amount: "",
      currency: "INR",
      interval: "monthly",
      status: "Active",
      nextBilling: new Date().toISOString().slice(0, 10),
      description: "",
    });
    setModalOpen(true);
  };

  const openEdit = (r: SubscriptionRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setForm({
      name: r.name,
      customerId: r.customerId || "",
      planName: r.planName,
      amount: String(r.amount),
      currency: r.currency || "INR",
      interval: r.interval || "monthly",
      status: r.status || "Active",
      nextBilling: r.nextBilling ? formatDate(r.nextBilling) : "",
      description: r.description || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/subscriptions", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          ...form,
          customerId: form.customerId || null,
          amount: Number(form.amount) || 0,
          nextBilling: form.nextBilling || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save subscription.");
      toast.success(editingId ? "Subscription updated" : "Subscription created");
      setModalOpen(false);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: SubscriptionRecord) => {
    if (!confirm(`Delete subscription "${r.name}"?`)) return;
    try {
      const res = await fetch(`/api/subscriptions?id=${r.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      toast.success("Subscription deleted");
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Delete failed.";
      setError(msg);
      toast.error(msg);
    }
  };

  const handleExport = () => {
    downloadCsv(
      "subscriptions.csv",
      ["Name", "Customer", "Plan", "Amount", "Currency", "Interval", "Status", "Next Billing"],
      rows.map((r) => [r.name, r.customer?.company || "", r.planName, r.amount, r.currency, r.interval, r.status, formatDate(r.nextBilling)])
    );
  };

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Subscriptions"
        subtitle="Manage recurring customer plans, billing intervals, and renewal dates"
        actions={
          <>
            <Button variant="secondary" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button variant="primary" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> New Subscription
            </Button>
          </>
        }
      />

      <div className="px-6 py-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Active Subscriptions</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">{summary.activeCount}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Total Subscriptions</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">{summary.totalCount}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Estimated MRR</p>
            <p className="mt-1 text-xl font-semibold text-[#15803D] tabular-nums">{formatCurrency(summary.mrr, "INR")}</p>
          </Card>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
            <Input
              className="pl-8"
              placeholder="Search subscriptions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select className="w-36" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Select className="w-36" value={intervalFilter} onChange={(e) => setIntervalFilter(e.target.value)}>
            <option value="">All Intervals</option>
            {INTERVALS.map((i) => <option key={i} value={i}>{i}</option>)}
          </Select>
        </div>

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>
        )}

        <Card className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={6} cols={8} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Repeat className="h-5 w-5" />}
              title="No subscriptions yet"
              description="Track recurring retainers, SaaS plans, and AMC contracts."
              action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Subscription</Button>}
            />
          ) : (
            <>
              <table className="w-full text-[13px]">
                <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Name</th>
                    <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                    <th className="px-4 py-2.5 text-left font-medium">Plan</th>
                    <th className="px-4 py-2.5 text-left font-medium">Interval</th>
                    <th className="px-4 py-2.5 text-left font-medium">Next Billing</th>
                    <th className="px-4 py-2.5 text-left font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E8EC]">
                  {pagedRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAFAFA]">
                      <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px] truncate" title={r.name}>{r.name}</td>
                      <td className="px-4 py-2.5 text-[#6E6E77] max-w-[240px] truncate" title={r.customer?.company || undefined}>
                        {r.customer ? (
                          <Link href="/customers" className="hover:underline text-[#171717]">
                            {r.customer.company}
                          </Link>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-[#6E6E77] max-w-[200px] truncate" title={r.planName}>{r.planName}</td>
                      <td className="px-4 py-2.5"><Badge tone="neutral">{r.interval}</Badge></td>
                      <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.nextBilling)}</td>
                      <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.amount, r.currency)}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <Button variant="ghost" size="xs" onClick={() => openEdit(r)} title="Edit subscription" aria-label="Edit subscription"><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="xs" onClick={() => handleDelete(r)} title="Delete subscription" aria-label="Delete subscription"><Trash2 className="h-3.5 w-3.5 text-[#DC2626]" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
            </>
          )}
        </Card>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Subscription" : "New Subscription"}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{formError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Subscription Name" required className="sm:col-span-2">
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Cloud Hosting Retainer" />
            </Field>
            <Field label="Customer">
              <Select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                <option value="">Select customer...</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
              </Select>
            </Field>
            <Field label="Plan Name" required>
              <Input required value={form.planName} onChange={(e) => setForm({ ...form, planName: e.target.value })} placeholder="e.g. Enterprise Pro" />
            </Field>
            <Field label="Amount" required>
              <Input required type="number" step="any" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </Select>
            </Field>
            <Field label="Billing Interval">
              <Select value={form.interval} onChange={(e) => setForm({ ...form, interval: e.target.value })}>
                {INTERVALS.map((i) => <option key={i} value={i}>{i}</option>)}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Next Billing Date" className="sm:col-span-2">
              <Input type="date" value={form.nextBilling} onChange={(e) => setForm({ ...form, nextBilling: e.target.value })} />
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save Subscription</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
