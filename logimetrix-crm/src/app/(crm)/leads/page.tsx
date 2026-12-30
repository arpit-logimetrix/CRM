"use client";

import React, { useEffect, useState, useCallback } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Search,
  LayoutGrid,
  List,
  Download,
  Code2,
  Printer,
  UserCheck,
  Trash2,
  Edit3,
  ShieldCheck,
  XCircle,
  Copy,
  Check,
  Sparkles,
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
} from "@/components/ui";
import { formatCurrency, formatDate, downloadCsv } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

interface LeadStatus {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  isDefault: boolean;
}
interface LeadSource {
  id: string;
  name: string;
}
interface Staff {
  id: string;
  name: string;
  email: string;
}
interface WebForm {
  id: string;
  name: string;
  token: string;
  submitText: string;
  successMsg: string;
  active: boolean;
}
interface Lead {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  value: number;
  description: string | null;
  tags: string | null;
  statusId: string | null;
  status: LeadStatus | null;
  sourceId: string | null;
  source: LeadSource | null;
  assignedToId: string | null;
  assignedTo: Staff | null;
  isLost: boolean;
  isJunk: boolean;
  gdprConsent: boolean;
  gdprDate: string | null;
  convertedCustomerId: string | null;
  convertedCustomer: { id: string; company: string } | null;
  aiScore: number | null;
  aiSummary: string | null;
  createdAt: string;
}

const emptyLeadForm = {
  id: "",
  name: "",
  title: "",
  company: "",
  email: "",
  phone: "",
  website: "",
  address: "",
  city: "",
  state: "",
  country: "India",
  value: "0",
  description: "",
  tags: "",
  statusId: "",
  sourceId: "",
  assignedToId: "",
  gdprConsent: false,
};

export default function LeadsPage() {
  const toast = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [statuses, setStatuses] = useState<LeadStatus[]>([]);
  const [sources, setSources] = useState<LeadSource[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [forms, setForms] = useState<WebForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters & view
  const [view, setView] = useState<"list" | "kanban">("list");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [includeLost, setIncludeLost] = useState(false);
  const [includeJunk, setIncludeJunk] = useState(false);
  const [page, setPage] = useState(1);

  // Selection & Drag
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);

  // Modals
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [formState, setFormState] = useState(emptyLeadForm);
  const [saving, setSaving] = useState(false);

  const [convertLead, setConvertLead] = useState<Lead | null>(null);
  const [convertCompany, setConvertCompany] = useState("");
  const [convertEmail, setConvertEmail] = useState("");

  const [printLead, setPrintLead] = useState<Lead | null>(null);

  const [webFormModal, setWebFormModal] = useState(false);
  const [newFormName, setNewFormName] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "all") params.set("statusId", statusFilter);
      if (sourceFilter !== "all") params.set("sourceId", sourceFilter);
      if (includeLost) params.set("includeLost", "true");
      if (includeJunk) params.set("includeJunk", "true");
      const res = await fetch(`/api/leads?${params.toString()}`);
      if (!res.ok) return;
      const json = await res.json();
      setLeads(json.leads ?? []);
      setStatuses(json.statuses ?? []);
      setSources(json.sources ?? []);
      setStaff(json.staff ?? []);
      setForms(json.forms ?? []);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sourceFilter, includeLost, includeJunk]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sourceFilter, includeLost, includeJunk]);

  const openNew = () => {
    setError("");
    const def = statuses.find((s) => s.isDefault) ?? statuses[0];
    setFormState({ ...emptyLeadForm, statusId: def?.id ?? "" });
    setLeadModalOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setError("");
    setFormState({
      id: lead.id,
      name: lead.name,
      title: lead.title ?? "",
      company: lead.company ?? "",
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      website: lead.website ?? "",
      address: lead.address ?? "",
      city: lead.city ?? "",
      state: lead.state ?? "",
      country: lead.country ?? "India",
      value: String(lead.value ?? 0),
      description: lead.description ?? "",
      tags: lead.tags ?? "",
      statusId: lead.statusId ?? "",
      sourceId: lead.sourceId ?? "",
      assignedToId: lead.assignedToId ?? "",
      gdprConsent: lead.gdprConsent,
    });
    setLeadModalOpen(true);
  };

  const saveLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const method = formState.id ? "PATCH" : "POST";
      const res = await fetch("/api/leads", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formState,
          value: Number(formState.value) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || "Failed to save lead";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(formState.id ? "Lead updated" : "Lead created");
      setLeadModalOpen(false);
      await load();
    } catch {
      setError("Failed to save lead");
      toast.error("Failed to save lead");
    } finally {
      setSaving(false);
    }
  };

  const deleteLead = async (id: string) => {
    if (!confirm("Delete this lead?")) return;
    try {
      const res = await fetch(`/api/leads?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Failed to delete lead");
        return;
      }
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success("Lead deleted");
      await load();
    } catch {
      toast.error("Failed to delete lead");
    }
  };

  const toggleFlag = async (lead: Lead, field: "isLost" | "isJunk") => {
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, [field]: !lead[field] }),
      });
      if (!res.ok) {
        toast.error("Failed to update lead");
        return;
      }
      toast.success("Lead updated");
      await load();
    } catch {
      toast.error("Failed to update lead");
    }
  };

  const handleKanbanDrop = async (targetStatusId: string) => {
    if (!dragLeadId) return;
    const id = dragLeadId;
    setDragLeadId(null);
    setLeads((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              statusId: targetStatusId,
              status: statuses.find((s) => s.id === targetStatusId) ?? l.status,
            }
          : l
      )
    );
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, statusId: targetStatusId }),
      });
      if (!res.ok) {
        toast.error("Failed to move lead");
        await load();
      }
    } catch {
      toast.error("Failed to move lead");
      await load();
    }
  };

  const runConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertLead) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "convert",
          id: convertLead.id,
          company: convertCompany,
          email: convertEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || "Conversion failed";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Lead converted to customer");
      setConvertLead(null);
      await load();
    } catch {
      setError("Conversion failed");
      toast.error("Conversion failed");
    } finally {
      setSaving(false);
    }
  };

  const runBulk = async (payload: Record<string, unknown>) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk", ids: selectedIds, ...payload }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Bulk action failed");
        return;
      }
      toast.success(`Updated ${selectedIds.length} lead(s)`);
      setSelectedIds([]);
      await load();
    } catch {
      toast.error("Bulk action failed");
    }
  };

  const exportCsv = () => {
    downloadCsv(
      "leads-export.csv",
      ["Name", "Company", "Email", "Phone", "Status", "Source", "Assigned To", "Value (INR)", "GDPR", "Created"],
      leads.map((l) => [
        l.name,
        l.company ?? "",
        l.email ?? "",
        l.phone ?? "",
        l.status?.name ?? "",
        l.source?.name ?? "",
        l.assignedTo?.name ?? "",
        l.value,
        l.gdprConsent ? "Yes" : "No",
        formatDate(l.createdAt),
      ])
    );
  };

  const createWebForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "createForm", name: newFormName || "Website Inquiry Form" }),
    });
    if (res.ok) {
      setNewFormName("");
      await load();
    }
  };

  const copySnippet = (form: WebForm) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const snippet = `<form onsubmit="fetch('${origin}/api/leads/capture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:'${form.token}',name:this.name.value,email:this.email.value,phone:this.phone.value,company:this.company.value,description:this.description.value})});return false;">
  <input name="name" placeholder="Full Name" required />
  <input name="email" type="email" placeholder="Email" />
  <input name="phone" placeholder="Phone" />
  <input name="company" placeholder="Company" />
  <textarea name="description" placeholder="How can we help?"></textarea>
  <button type="submit">${form.submitText}</button>
</form>`;
    navigator.clipboard.writeText(snippet);
    setCopiedId(form.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const allSelected = leads.length > 0 && selectedIds.length === leads.length;
  const pageSize = 25;
  const pagedLeads = leads.slice((page - 1) * pageSize, page * pageSize);

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openNew();
    const qVal = p.get("q") || p.get("open");
    if (qVal !== null) setSearch(qVal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Leads"
        subtitle={`${leads.length} lead${leads.length === 1 ? "" : "s"} in pipeline`}
        actions={
          <>
            <div className="inline-flex rounded-md border border-[#E8E8EC] p-0.5 bg-[#F7F7F8]">
              <button
                onClick={() => setView("list")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  view === "list" ? "bg-white text-[#171717] shadow-sm" : "text-[#6E6E77]"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                onClick={() => setView("kanban")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                  view === "kanban" ? "bg-white text-[#171717] shadow-sm" : "text-[#6E6E77]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kanban
              </button>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setWebFormModal(true)}>
              <Code2 className="h-3.5 w-3.5" />
              Web Form
            </Button>
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openNew}>
              <Plus className="h-3.5 w-3.5" />
              Add Lead
            </Button>
          </>
        }
      />

      <main className="px-6 py-4 space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-[#A3A3A3] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, email…"
              className="pl-8"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
            <option value="all">All Statuses</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="w-40">
            <option value="all">All Sources</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#525252] px-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeLost}
              onChange={(e) => setIncludeLost(e.target.checked)}
              className="rounded border-[#D4D4D4]"
            />
            Show Lost
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#525252] px-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeJunk}
              onChange={(e) => setIncludeJunk(e.target.checked)}
              className="rounded border-[#D4D4D4]"
            />
            Show Junk
          </label>
        </div>

        {/* Bulk action bar */}
        {selectedIds.length > 0 && (
          <Card className="p-2.5 bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#171717] px-1">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                className="w-36 h-7 text-xs"
                value=""
                aria-label="Set status for selected leads"
                onChange={(e) => {
                  if (e.target.value) runBulk({ statusId: e.target.value });
                }}
              >
                <option value="">Set status…</option>
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select
                className="w-36 h-7 text-xs"
                value=""
                aria-label="Assign selected leads"
                onChange={(e) => {
                  if (e.target.value) runBulk({ assignedToId: e.target.value });
                }}
              >
                <option value="">Assign to…</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
              <Button variant="secondary" size="xs" onClick={() => runBulk({ isLost: true })}>
                Mark Lost
              </Button>
              <Button variant="secondary" size="xs" onClick={() => runBulk({ isJunk: true })}>
                Mark Junk
              </Button>
              <Button
                variant="danger"
                size="xs"
                onClick={() => {
                  if (confirm(`Delete ${selectedIds.length} selected lead(s)?`)) {
                    runBulk({ delete: true });
                  }
                }}
              >
                Delete
              </Button>
            </div>
          </Card>
        )}

        {/* Content */}
        {loading ? (
          <Card>
            <TableSkeleton rows={8} cols={7} />
          </Card>
        ) : leads.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No leads found"
              description="Try adjusting your filters or add a new lead to get started."
              action={
                <Button variant="primary" size="sm" onClick={openNew}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Lead
                </Button>
              }
            />
          </Card>
        ) : view === "list" ? (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium uppercase tracking-wide text-[#6E6E77]">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? leads.map((l) => l.id) : [])
                      }
                    />
                  </th>
                  <th className="py-2.5 px-3">Lead</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Assigned</th>
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3">Flags</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E8EC]">
                {pagedLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[#F7F7F8]">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${lead.name}`}
                        checked={selectedIds.includes(lead.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, lead.id]
                              : prev.filter((x) => x !== lead.id)
                          )
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3 max-w-[240px]">
                      <p className="font-medium text-[#171717] truncate" title={lead.name}>{lead.name}</p>
                      <p
                        className="text-xs text-[#6E6E77] truncate"
                        title={[lead.company, lead.email].filter(Boolean).join(" · ") || undefined}
                      >
                        {[lead.company, lead.email].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      {lead.status ? (
                        <Badge tone={statusTone(lead.status.name)}>{lead.status.name}</Badge>
                      ) : (
                        <span className="text-xs text-[#A3A3A3]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#525252]">
                      {lead.source?.name ?? "—"}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#525252]">
                      {lead.assignedTo?.name ?? "Unassigned"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium text-[#171717] tabular-nums">
                      {formatCurrency(lead.value, "INR")}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {lead.gdprConsent && (
                          <Badge tone="green">
                            <ShieldCheck className="h-3 w-3 mr-0.5" />
                            GDPR
                          </Badge>
                        )}
                        {lead.aiScore !== null && (
                          <Badge tone="purple">
                            <Sparkles className="h-3 w-3 mr-0.5" />
                            {lead.aiScore}
                          </Badge>
                        )}
                        {lead.convertedCustomerId && <Badge tone="green">Customer</Badge>}
                        {lead.isLost && <Badge tone="red">Lost</Badge>}
                        {lead.isJunk && <Badge tone="neutral">Junk</Badge>}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {!lead.convertedCustomerId && (
                          <Button
                            variant="ghost"
                            size="xs"
                            title="Convert to Customer"
                            aria-label="Convert to Customer"
                            onClick={() => {
                              setError("");
                              setConvertLead(lead);
                              setConvertCompany(lead.company || lead.name);
                              setConvertEmail(lead.email || "");
                            }}
                          >
                            <UserCheck className="h-3.5 w-3.5 text-[#15803D]" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          title="Print Lead Sheet"
                          aria-label="Print Lead Sheet"
                          onClick={() => setPrintLead(lead)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          title={lead.isLost ? "Unmark Lost" : "Mark Lost"}
                          aria-label={lead.isLost ? "Unmark Lost" : "Mark Lost"}
                          onClick={() => toggleFlag(lead, "isLost")}
                        >
                          <XCircle className="h-3.5 w-3.5 text-[#B45309]" />
                        </Button>
                        <Button variant="ghost" size="xs" title="Edit" aria-label="Edit lead" onClick={() => openEdit(lead)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          title="Delete"
                          aria-label="Delete lead"
                          onClick={() => deleteLead(lead.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} pageSize={pageSize} total={leads.length} onChange={setPage} />
          </Card>
        ) : (
          /* Kanban View */
          <div className="flex gap-3 overflow-x-auto pb-4">
            {statuses.map((st) => {
              const colLeads = leads.filter((l) => l.statusId === st.id);
              const colValue = colLeads.reduce((s, l) => s + (l.value || 0), 0);
              return (
                <div
                  key={st.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleKanbanDrop(st.id)}
                  className="w-72 shrink-0 rounded-lg border border-[#E8E8EC] bg-[#F7F7F8] flex flex-col max-h-[72vh]"
                >
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#E8E8EC] bg-white rounded-t-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      <span className="text-xs font-semibold text-[#171717] truncate">
                        {st.name}
                      </span>
                      <span className="text-[11px] text-[#6E6E77] tabular-nums">
                        {colLeads.length}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6E6E77] tabular-nums">
                      {formatCurrency(colValue, "INR")}
                    </span>
                  </div>
                  <div className="p-2 space-y-2 overflow-y-auto flex-1">
                    {colLeads.map((lead) => (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={() => setDragLeadId(lead.id)}
                        onClick={() => openEdit(lead)}
                        className="rounded-md border border-[#E8E8EC] bg-white p-3 cursor-grab active:cursor-grabbing hover:border-[#D4D4D4] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-medium text-[#171717] leading-snug">
                            {lead.name}
                          </p>
                          {lead.aiScore !== null && (
                            <Badge tone="purple">{lead.aiScore}</Badge>
                          )}
                        </div>
                        {lead.company && (
                          <p className="text-xs text-[#6E6E77] mt-0.5 truncate">{lead.company}</p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between text-xs">
                          <span className="font-medium text-[#171717] tabular-nums">
                            {formatCurrency(lead.value, "INR")}
                          </span>
                          <span className="text-[#6E6E77] truncate max-w-[120px]">
                            {lead.assignedTo?.name ?? "Unassigned"}
                          </span>
                        </div>
                      </div>
                    ))}
                    {colLeads.length === 0 && (
                      <p className="py-6 text-center text-[11px] text-[#A3A3A3]">Drop lead here</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Add/Edit Lead Modal */}
      <Modal
        open={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        title={formState.id ? "Edit Lead" : "Add Lead"}
        size="lg"
      >
        <form onSubmit={saveLead} className="space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Name" required>
              <Input
                required
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
              />
            </Field>
            <Field label="Company">
              <Input
                value={formState.company}
                onChange={(e) => setFormState({ ...formState, company: e.target.value })}
              />
            </Field>
            <Field label="Email (unique)">
              <Input
                type="email"
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={formState.phone}
                onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
              />
            </Field>
            <Field label="Status">
              <Select
                value={formState.statusId}
                onChange={(e) => setFormState({ ...formState, statusId: e.target.value })}
              >
                <option value="">Select status</option>
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Source">
              <Select
                value={formState.sourceId}
                onChange={(e) => setFormState({ ...formState, sourceId: e.target.value })}
              >
                <option value="">Select source</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assigned To">
              <Select
                value={formState.assignedToId}
                onChange={(e) => setFormState({ ...formState, assignedToId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Expected Value (INR)">
              <Input
                type="number"
                min="0"
                value={formState.value}
                onChange={(e) => setFormState({ ...formState, value: e.target.value })}
              />
            </Field>
            <Field label="Job Title">
              <Input
                value={formState.title}
                onChange={(e) => setFormState({ ...formState, title: e.target.value })}
              />
            </Field>
            <Field label="Website">
              <Input
                value={formState.website}
                onChange={(e) => setFormState({ ...formState, website: e.target.value })}
              />
            </Field>
            <Field label="City">
              <Input
                value={formState.city}
                onChange={(e) => setFormState({ ...formState, city: e.target.value })}
              />
            </Field>
            <Field label="Tags (comma-separated)">
              <Input
                value={formState.tags}
                onChange={(e) => setFormState({ ...formState, tags: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Description / Notes">
            <Textarea
              rows={3}
              value={formState.description}
              onChange={(e) => setFormState({ ...formState, description: e.target.value })}
            />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
            <input
              type="checkbox"
              checked={formState.gdprConsent}
              onChange={(e) => setFormState({ ...formState, gdprConsent: e.target.checked })}
            />
            GDPR consent obtained from this lead
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" variant="secondary" onClick={() => setLeadModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {formState.id ? "Save Changes" : "Create Lead"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Convert Lead to Customer Modal */}
      <Modal
        open={Boolean(convertLead)}
        onClose={() => setConvertLead(null)}
        title="Convert Lead to Customer"
        size="sm"
      >
        <form onSubmit={runConvert} className="space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          <p className="text-xs text-[#525252]">
            This atomically creates a Customer record and primary Contact from{" "}
            <strong>{convertLead?.name}</strong>.
          </p>
          <Field label="Customer Company Name" required>
            <Input
              required
              value={convertCompany}
              onChange={(e) => setConvertCompany(e.target.value)}
            />
          </Field>
          <Field label="Primary Contact Email">
            <Input
              type="email"
              value={convertEmail}
              onChange={(e) => setConvertEmail(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" variant="secondary" onClick={() => setConvertLead(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Convert to Customer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Printable Lead Sheet Modal */}
      <Modal
        open={Boolean(printLead)}
        onClose={() => setPrintLead(null)}
        title="Printable Lead Sheet"
        size="md"
      >
        {printLead && (
          <div className="space-y-4 text-[13px]">
            <div className="flex items-start justify-between border-b border-[#E8E8EC] pb-3">
              <div>
                <h2 className="text-lg font-semibold text-[#171717]">{printLead.name}</h2>
                <p className="text-xs text-[#6E6E77]">
                  {[printLead.title, printLead.company].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Badge tone={statusTone(printLead.status?.name || "")}>
                {printLead.status?.name ?? "New"}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#6E6E77]">Email:</span>{" "}
                <span className="font-medium text-[#171717]">{printLead.email || "—"}</span>
              </div>
              <div>
                <span className="text-[#6E6E77]">Phone:</span>{" "}
                <span className="font-medium text-[#171717]">{printLead.phone || "—"}</span>
              </div>
              <div>
                <span className="text-[#6E6E77]">Source:</span>{" "}
                <span className="font-medium text-[#171717]">{printLead.source?.name || "—"}</span>
              </div>
              <div>
                <span className="text-[#6E6E77]">Value:</span>{" "}
                <span className="font-medium text-[#171717] tabular-nums">
                  {formatCurrency(printLead.value, "INR")}
                </span>
              </div>
              <div>
                <span className="text-[#6E6E77]">Owner:</span>{" "}
                <span className="font-medium text-[#171717]">
                  {printLead.assignedTo?.name || "Unassigned"}
                </span>
              </div>
              <div>
                <span className="text-[#6E6E77]">GDPR Consent:</span>{" "}
                <span className="font-medium text-[#171717]">
                  {printLead.gdprConsent ? `Yes (${formatDate(printLead.gdprDate)})` : "No"}
                </span>
              </div>
            </div>
            {printLead.description && (
              <div className="rounded-md bg-[#FAFAFA] border border-[#E8E8EC] p-3 text-xs text-[#525252]">
                {printLead.description}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC] print:hidden">
              <Button variant="secondary" onClick={() => setPrintLead(null)}>
                Close
              </Button>
              <Button variant="primary" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Web-to-Lead Form Generator Modal */}
      <Modal
        open={webFormModal}
        onClose={() => setWebFormModal(false)}
        title="Web-to-Lead Form Generator"
        size="lg"
      >
        <div className="space-y-4">
          <form onSubmit={createWebForm} className="flex items-center gap-2">
            <Input
              value={newFormName}
              onChange={(e) => setNewFormName(e.target.value)}
              placeholder="Form name (e.g. Website Contact Form)"
            />
            <Button type="submit" variant="primary" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Generate Token
            </Button>
          </form>
          <p className="text-xs text-[#6E6E77]">
            Submissions post publicly to <code className="text-[#171717]">POST /api/leads/capture</code> verified by the form token.
          </p>
          <div className="divide-y divide-[#E8E8EC] border border-[#E8E8EC] rounded-lg">
            {forms.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#A3A3A3]">
                No Web-to-Lead forms yet. Generate one above.
              </p>
            ) : (
              forms.map((f) => (
                <div key={f.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-[#171717]">{f.name}</p>
                    <p className="text-[11px] font-mono text-[#6E6E77]">Token: {f.token}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" size="xs" onClick={() => copySnippet(f)}>
                      {copiedId === f.id ? (
                        <>
                          <Check className="h-3 w-3 text-[#15803D]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy HTML
                        </>
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label="Delete web form"
                      onClick={async () => {
                        await fetch(`/api/leads?formId=${encodeURIComponent(f.id)}`, {
                          method: "DELETE",
                        });
                        toast.success("Web form deleted");
                        await load();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
