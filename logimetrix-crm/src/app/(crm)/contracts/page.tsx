"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Search,
  Download,
  FileSignature,
  Pencil,
  Trash2,
  Printer,
  AlertTriangle,
  Copy,
} from "lucide-react";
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
  Tabs,
} from "@/components/ui";
import { formatCurrency, formatDate, downloadCsv, cn } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

interface ContractTypeRecord {
  id: string;
  name: string;
  _count?: { contracts: number };
}

interface ContractRecord {
  id: string;
  subject: string;
  customerId?: string | null;
  customer?: { id: string; company: string } | null;
  typeId?: string | null;
  type?: { id: string; name: string } | null;
  value: number;
  currency: string;
  startDate: string;
  endDate?: string | null;
  content?: string | null;
  status: string;
  isTemplate: boolean;
  expiringSoon?: boolean;
}

interface CustomerOption {
  id: string;
  company: string;
}

const STATUSES = ["Draft", "Active", "Signed", "Expired", "Cancelled"];
const PAGE_SIZE = 25;

export default function ContractsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"contracts" | "templates" | "types">("contracts");
  const [rows, setRows] = useState<ContractRecord[]>([]);
  const [types, setTypes] = useState<ContractTypeRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, expiringSoon: 0, templates: 0, totalValue: 0 });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [printContract, setPrintContract] = useState<ContractRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    subject: "",
    customerId: "",
    typeId: "",
    value: "",
    currency: "INR",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    content: "",
    status: "Active",
    isTemplate: false,
  });
  const [typeName, setTypeName] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (typeFilter) params.set("typeId", typeFilter);
      if (tab === "templates") params.set("isTemplate", "true");
      if (tab === "contracts") {
        params.set("isTemplate", "false");
        if (expiringOnly) params.set("expiringSoon", "true");
      }
      const res = await fetch(`/api/contracts?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load contracts.");
      setRows(json.data || []);
      setTypes(json.types || []);
      setCustomers(json.customers || []);
      if (json.summary) setSummary(json.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load contracts.");
    } finally {
      setLoading(false);
    }
  }, [tab, search, statusFilter, typeFilter, expiringOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [tab, search, statusFilter, typeFilter, expiringOnly]);

  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pagedTypes = types.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openCreate = (asTemplate = false) => {
    setEditingId(null);
    setFormError(null);
    setForm({
      subject: "",
      customerId: asTemplate ? "" : customers[0]?.id || "",
      typeId: types[0]?.id || "",
      value: "",
      currency: "INR",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: "",
      content: "",
      status: asTemplate ? "Draft" : "Active",
      isTemplate: asTemplate,
    });
    setModalOpen(true);
  };

  const openEdit = (r: ContractRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setForm({
      subject: r.subject,
      customerId: r.customerId || "",
      typeId: r.typeId || "",
      value: String(r.value || 0),
      currency: r.currency || "INR",
      startDate: formatDate(r.startDate),
      endDate: r.endDate ? formatDate(r.endDate) : "",
      content: r.content || "",
      status: r.status,
      isTemplate: r.isTemplate,
    });
    setModalOpen(true);
  };

  const useTemplate = (tpl: ContractRecord) => {
    setEditingId(null);
    setFormError(null);
    setForm({
      subject: `${tpl.subject} — Copy`,
      customerId: customers[0]?.id || "",
      typeId: tpl.typeId || "",
      value: String(tpl.value || 0),
      currency: tpl.currency || "INR",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: "",
      content: tpl.content || "",
      status: "Draft",
      isTemplate: false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/contracts", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          ...form,
          customerId: form.customerId || null,
          typeId: form.typeId || null,
          value: Number(form.value) || 0,
          endDate: form.endDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save contract.");
      toast.success(editingId ? "Contract updated" : form.isTemplate ? "Template created" : "Contract created");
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

  const handleSaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "type", name: typeName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create contract type.");
      toast.success("Contract type created");
      setTypeName("");
      setTypeModalOpen(false);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, label: string, isType = false) => {
    if (!confirm(`Delete "${label}"?`)) return;
    try {
      const url = isType ? `/api/contracts?entity=type&id=${id}` : `/api/contracts?id=${id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      toast.success(isType ? "Contract type deleted" : "Contract deleted");
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Delete failed.";
      setError(msg);
      toast.error(msg);
    }
  };

  const handleExport = () => {
    downloadCsv(
      "contracts.csv",
      ["Subject", "Customer", "Type", "Value", "Start Date", "End Date", "Status", "Expiring Soon"],
      rows.map((r) => [
        r.subject,
        r.customer?.company || "",
        r.type?.name || "",
        r.value,
        formatDate(r.startDate),
        formatDate(r.endDate),
        r.status,
        r.expiringSoon ? "Yes" : "No",
      ])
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
        title="Contracts"
        subtitle="Manage agreements, reusable templates, contract types, and 7-day expiry alerts"
        actions={
          <>
            <Button variant="secondary" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {tab === "types" ? (
              <Button variant="primary" onClick={() => { setFormError(null); setTypeModalOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> New Type
              </Button>
            ) : (
              <Button variant="primary" onClick={() => openCreate(tab === "templates")}>
                <Plus className="h-3.5 w-3.5" /> New {tab === "templates" ? "Template" : "Contract"}
              </Button>
            )}
          </>
        }
      />

      <div className="px-6 py-4 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Active Contracts</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-[#171717]">{summary.active}</p>
          </Card>
          <Card className={cn("px-4 py-3", summary.expiringSoon > 0 && "border-[#FDE68A] bg-[#FFFBEB]")}>
            <p className="text-xs text-[#6E6E77] flex items-center gap-1">
              {summary.expiringSoon > 0 && <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />}
              Expiring in 7 Days
            </p>
            <p className={cn("mt-1 text-xl font-semibold tabular-nums", summary.expiringSoon > 0 ? "text-[#B45309]" : "text-[#171717]")}>
              {summary.expiringSoon}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Templates</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-[#171717]">{summary.templates}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Total Contract Value</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-[#15803D]">{formatCurrency(summary.totalValue, "INR")}</p>
          </Card>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            tabs={[
              { key: "contracts", label: "Contracts", count: summary.total },
              { key: "templates", label: "Templates", count: summary.templates },
              { key: "types", label: "Contract Types", count: types.length },
            ]}
            active={tab}
            onChange={(k) => setTab(k as "contracts" | "templates" | "types")}
          />

          {tab !== "types" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
                <Input className="pl-8" placeholder="Search contracts..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Select className="w-36" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="">All Types</option>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
              {tab === "contracts" && (
                <>
                  <Select className="w-36" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="">All Statuses</option>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                  <Button
                    variant={expiringOnly ? "danger" : "secondary"}
                    onClick={() => setExpiringOnly((v) => !v)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> Expiring Soon
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>
        )}

        {tab === "types" ? (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={4} cols={3} />
            ) : types.length === 0 ? (
              <EmptyState
                icon={<FileSignature className="h-5 w-5" />}
                title="No contract types yet"
                description="Create categories such as NDA, MSA, SLA, or Retainer Agreement."
                action={<Button variant="primary" onClick={() => setTypeModalOpen(true)}><Plus className="h-3.5 w-3.5" /> New Type</Button>}
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Type Name</th>
                      <th className="px-4 py-2.5 text-right font-medium">Contracts</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {pagedTypes.map((t) => (
                      <tr key={t.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px] truncate" title={t.name}>{t.name}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-[#6E6E77]">{t._count?.contracts ?? 0}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Button variant="ghost" size="xs" onClick={() => handleDelete(t.id, t.name, true)} title="Delete type" aria-label="Delete contract type">
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={types.length} onChange={setPage} />
              </>
            )}
          </Card>
        ) : (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={6} cols={tab === "contracts" ? 8 : 5} />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<FileSignature className="h-5 w-5" />}
                title={tab === "templates" ? "No contract templates yet" : "No contracts yet"}
                description="Create contracts or save reusable legal templates for faster onboarding."
                action={<Button variant="primary" onClick={() => openCreate(tab === "templates")}><Plus className="h-3.5 w-3.5" /> New {tab === "templates" ? "Template" : "Contract"}</Button>}
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Subject</th>
                      {tab === "contracts" && <th className="px-4 py-2.5 text-left font-medium">Customer</th>}
                      <th className="px-4 py-2.5 text-left font-medium">Type</th>
                      {tab === "contracts" && <th className="px-4 py-2.5 text-left font-medium">Start</th>}
                      {tab === "contracts" && <th className="px-4 py-2.5 text-left font-medium">End</th>}
                      <th className="px-4 py-2.5 text-left font-medium">Status</th>
                      <th className="px-4 py-2.5 text-right font-medium">Value</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {pagedRows.map((r) => (
                      <tr key={r.id} className={cn("hover:bg-[#FAFAFA]", r.expiringSoon && "bg-[#FFFBEB]/60")}>
                        <td className="px-4 py-2.5 font-medium text-[#171717]">
                          <div className="flex items-center gap-2 max-w-[240px]">
                            <span className="truncate" title={r.subject}>{r.subject}</span>
                            {r.expiringSoon && (
                              <Badge tone="amber">
                                <AlertTriangle className="h-3 w-3 mr-1" /> Expiring Soon
                              </Badge>
                            )}
                            {r.isTemplate && <Badge tone="purple">Template</Badge>}
                          </div>
                        </td>
                        {tab === "contracts" && <td className="px-4 py-2.5 text-[#6E6E77] max-w-[240px] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "—"}</td>}
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77]">{r.type?.name || "—"}</td>
                        {tab === "contracts" && <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.startDate)}</td>}
                        {tab === "contracts" && <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.endDate)}</td>}
                        <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.value, r.currency)}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {r.isTemplate && (
                            <Button variant="secondary" size="xs" className="mr-1" onClick={() => useTemplate(r)}>
                              <Copy className="h-3 w-3" /> Use
                            </Button>
                          )}
                          <Button variant="ghost" size="xs" onClick={() => setPrintContract(r)} title="Print" aria-label="Print contract">
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => openEdit(r)} title="Edit" aria-label="Edit contract">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => handleDelete(r.id, r.subject)} title="Delete" aria-label="Delete contract">
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
              </>
            )}
          </Card>
        )}
      </div>

      {/* CONTRACT MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Contract" : form.isTemplate ? "New Contract Template" : "New Contract"}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{formError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Subject" required className="sm:col-span-2">
              <Input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Annual Master Service Agreement" />
            </Field>
            <Field label="Customer">
              <Select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                <option value="">None / Template</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
              </Select>
            </Field>
            <Field label="Contract Type">
              <Select value={form.typeId} onChange={(e) => setForm({ ...form, typeId: e.target.value })}>
                <option value="">Select type...</option>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="Contract Value">
              <Input type="number" step="any" min="0" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Start Date">
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="End Date">
              <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#171717]">
              <input type="checkbox" checked={form.isTemplate} onChange={(e) => setForm({ ...form, isTemplate: e.target.checked })} />
              Save as reusable contract template
            </label>
            <Field label="Contract Content / Clauses" className="sm:col-span-2">
              <Textarea rows={6} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Enter contract terms, scope of work, deliverables, and signatures..." />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save</Button>
          </div>
        </form>
      </Modal>

      {/* CONTRACT TYPE MODAL */}
      <Modal open={typeModalOpen} onClose={() => setTypeModalOpen(false)} title="New Contract Type" size="sm">
        <form onSubmit={handleSaveType} className="space-y-3">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{formError}</div>
          )}
          <Field label="Type Name" required>
            <Input required value={typeName} onChange={(e) => setTypeName(e.target.value)} placeholder="e.g. NDA, SLA, MSA" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTypeModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Create Type</Button>
          </div>
        </form>
      </Modal>

      {/* PRINTABLE CONTRACT VIEW */}
      <Modal open={Boolean(printContract)} onClose={() => setPrintContract(null)} title="Printable Contract" size="lg">
        {printContract && (
          <div className="space-y-4">
            <div className="space-y-4 border border-[#E8E8EC] rounded-lg p-6 text-[13px]">
              <div className="flex items-start justify-between border-b border-[#E8E8EC] pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#171717]">{printContract.subject}</h2>
                  <p className="text-xs text-[#6E6E77]">{printContract.type?.name || "Contract Agreement"}</p>
                </div>
                <div className="text-right">
                  <Badge tone={statusTone(printContract.status)}>{printContract.status}</Badge>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-[#171717]">
                    {formatCurrency(printContract.value, printContract.currency)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs bg-[#FAFAFA] rounded-lg p-3 border border-[#E8E8EC]">
                <div><span className="text-[#6E6E77] block">Customer</span><span className="font-medium text-[#171717]">{printContract.customer?.company || "—"}</span></div>
                <div><span className="text-[#6E6E77] block">Start Date</span><span className="font-medium tabular-nums text-[#171717]">{formatDate(printContract.startDate)}</span></div>
                <div><span className="text-[#6E6E77] block">End Date</span><span className="font-medium tabular-nums text-[#171717]">{formatDate(printContract.endDate)}</span></div>
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#262626] min-h-[160px]">
                {printContract.content || "No contract body content provided."}
              </div>
              <div className="grid grid-cols-2 gap-8 pt-8 border-t border-[#E8E8EC] text-xs text-[#6E6E77]">
                <div>
                  <div className="border-b border-[#A3A3A3] h-8 mb-1"></div>
                  <p>Authorized Signatory — Logimetrix CRM</p>
                </div>
                <div>
                  <div className="border-b border-[#A3A3A3] h-8 mb-1"></div>
                  <p>Client Signatory — {printContract.customer?.company || "Customer"}</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 print:hidden">
              <Button variant="secondary" onClick={() => setPrintContract(null)}>Close</Button>
              <Button variant="primary" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print Contract
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
