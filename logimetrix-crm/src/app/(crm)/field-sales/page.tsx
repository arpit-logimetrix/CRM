"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  MapPin,
  Plus,
  Search,
  Download,
  LocateFixed,
  LogOut,
  CheckCircle2,
  Clock,
  Paperclip,
  Trash2,
  Edit3,
  ListTodo,
  ExternalLink,
  Upload,
  FileText,
  Image as ImageIcon,
  Users,
  BarChart3,
  X,
  AlertCircle,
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
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import { cn, downloadCsv, formatDate } from "@/lib/format";

interface VisitAttachment {
  name: string;
  url: string;
  mimeType: string;
  size: number;
  category?: string;
}

interface FollowUpTaskRef {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  priority: string;
}

interface FieldVisit {
  id: string;
  salespersonId: string;
  salespersonName: string | null;
  entityType: "lead" | "customer" | string;
  entityId: string | null;
  entityName: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  checkInAt: string;
  checkOutAt: string | null;
  status: "Checked In" | "Completed" | "Cancelled" | string;
  outcome: string | null;
  comments: string | null;
  attachments: VisitAttachment[];
  followUpTaskId: string | null;
  followUpTask: FollowUpTaskRef | null;
  createdAt: string;
  updatedAt: string;
}

interface StaffOption {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
}

interface LeadOption {
  id: string;
  name: string;
  company: string | null;
  city: string | null;
  phone: string | null;
}

interface CustomerOption {
  id: string;
  company: string;
  billingCity: string | null;
  phone: string | null;
}

interface Summary {
  totalVisits: number;
  checkedIn: number;
  completed: number;
  cancelled: number;
  pendingFollowUps: number;
  bySalesperson: {
    salespersonId: string;
    salespersonName: string;
    total: number;
    checkedIn: number;
    completed: number;
    interested: number;
    followUpNeeded: number;
    closedWon: number;
    pendingFollowUps: number;
  }[];
  byOutcome: { outcome: string; count: number }[];
}

const OUTCOMES = [
  "Interested",
  "Follow-Up Needed",
  "Closed Won",
  "No Response",
  "Not Interested",
] as const;

const ATTACHMENT_CATEGORIES = ["Photo", "Visiting Card", "Document / PDF", "Other"] as const;
const PAGE_SIZE = 25;

function outcomeTone(outcome: string | null): "neutral" | "blue" | "green" | "amber" | "red" | "purple" {
  switch (outcome) {
    case "Closed Won":
      return "green";
    case "Interested":
      return "purple";
    case "Follow-Up Needed":
      return "amber";
    case "Not Interested":
      return "red";
    case "No Response":
      return "neutral";
    default:
      return "neutral";
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function calcDuration(checkInAt: string, checkOutAt: string | null): string {
  if (!checkOutAt) return "Active";
  const ms = new Date(checkOutAt).getTime() - new Date(checkInAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

const emptyForm = {
  entityType: "lead",
  entityId: "",
  entityName: "",
  salespersonId: "",
  location: "",
  latitude: "",
  longitude: "",
  status: "Checked In",
  outcome: "",
  comments: "",
  attachments: [] as VisitAttachment[],
};

export default function FieldSalesPage() {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"visits" | "reports">("visits");
  const [loading, setLoading] = useState(true);
  const [visits, setVisits] = useState<FieldVisit[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [summary, setSummary] = useState<Summary>({
    totalVisits: 0,
    checkedIn: 0,
    completed: 0,
    cancelled: 0,
    pendingFollowUps: 0,
    bySalesperson: [],
    byOutcome: [],
  });

  // Filters
  const [q, setQ] = useState("");
  const [salespersonFilter, setSalespersonFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  // Visit modal (check-in / check-out / edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit" | "checkout">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [uploadCategory, setUploadCategory] = useState<string>("Photo");
  const [uploading, setUploading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  // Follow-up Task modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskVisit, setTaskVisit] = useState<FieldVisit | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    dueDate: "",
    priority: "Medium",
    assignedToId: "",
    description: "",
  });
  const [creatingTask, setCreatingTask] = useState(false);

  // Delete confirmation
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadVisits = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (salespersonFilter) params.set("salespersonId", salespersonFilter);
      if (entityTypeFilter) params.set("entityType", entityTypeFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (outcomeFilter) params.set("outcome", outcomeFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/field-sales?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to load field visits.");
      }
      const data = await res.json();
      setVisits(data.visits || []);
      setStaff(data.staff || []);
      setLeads(data.leads || []);
      setCustomers(data.customers || []);
      if (data.currentUser?.id) setCurrentUserId(data.currentUser.id);
      if (data.summary) setSummary(data.summary);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load field visits.");
    } finally {
      setLoading(false);
    }
  }, [q, salespersonFilter, entityTypeFilter, statusFilter, outcomeFilter, fromDate, toDate, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadVisits();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadVisits]);

  useEffect(() => {
    setPage(1);
  }, [q, salespersonFilter, entityTypeFilter, statusFilter, outcomeFilter, fromDate, toDate]);

  const handleUrlParam = useCallback((params: URLSearchParams) => {
    const t = params.get("tab");
    if (t === "reports" || t === "visits") setTab(t);
    const sp = params.get("salespersonId");
    if (sp !== null) setSalespersonFilter(sp);
    const st = params.get("status");
    if (st !== null) setStatusFilter(st);
    const oc = params.get("outcome");
    if (oc !== null) setOutcomeFilter(oc);
  }, []);

  const pagedVisits = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return visits.slice(start, start + PAGE_SIZE);
  }, [visits, page]);

  const hasFilters = Boolean(
    q || salespersonFilter || entityTypeFilter || statusFilter || outcomeFilter || fromDate || toDate
  );

  const clearFilters = () => {
    setQ("");
    setSalespersonFilter("");
    setEntityTypeFilter("");
    setStatusFilter("");
    setOutcomeFilter("");
    setFromDate("");
    setToDate("");
  };

  const openCheckInModal = () => {
    setModalMode("create");
    setEditingId(null);
    setForm({
      ...emptyForm,
      salespersonId: currentUserId || staff[0]?.id || "",
    });
    setModalOpen(true);
  };

  const openEditModal = (v: FieldVisit, mode: "edit" | "checkout" = "edit") => {
    setModalMode(mode);
    setEditingId(v.id);
    setForm({
      entityType: v.entityType === "customer" ? "customer" : "lead",
      entityId: v.entityId || "",
      entityName: v.entityName,
      salespersonId: v.salespersonId,
      location: v.location || "",
      latitude: v.latitude !== null && v.latitude !== undefined ? String(v.latitude) : "",
      longitude: v.longitude !== null && v.longitude !== undefined ? String(v.longitude) : "",
      status: mode === "checkout" ? "Completed" : v.status,
      outcome: v.outcome || "",
      comments: v.comments || "",
      attachments: Array.isArray(v.attachments) ? v.attachments : [],
    });
    setModalOpen(true);
  };

  const openFollowUpModal = (v: FieldVisit) => {
    const defaultDue = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setTaskVisit(v);
    setTaskForm({
      title: `Follow up: ${v.entityName}`,
      dueDate: defaultDue,
      priority: v.outcome === "Closed Won" ? "Low" : "Medium",
      assignedToId: v.salespersonId || currentUserId || "",
      description: [
        `Follow-up from field visit with ${v.entityName}.`,
        v.location ? `Location: ${v.location}` : "",
        v.outcome ? `Outcome: ${v.outcome}` : "",
        v.comments ? `Notes: ${v.comments}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    });
    setTaskModalOpen(true);
  };

  const handleEntitySelect = (entityId: string) => {
    if (!entityId) {
      setForm((f) => ({ ...f, entityId: "" }));
      return;
    }
    if (form.entityType === "customer") {
      const c = customers.find((x) => x.id === entityId);
      setForm((f) => ({
        ...f,
        entityId,
        entityName: c?.company || f.entityName,
        location: f.location || c?.billingCity || "",
      }));
    } else {
      const l = leads.find((x) => x.id === entityId);
      setForm((f) => ({
        ...f,
        entityId,
        entityName: l ? (l.company ? `${l.name} — ${l.company}` : l.name) : f.entityName,
        location: f.location || l?.city || "",
      }));
    }
  };

  const captureGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Geolocation is not supported by this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setForm((f) => ({ ...f, latitude: lat, longitude: lng }));
        toast.success(`GPS captured: ${lat}, ${lng}`);
        setLocating(false);
      },
      (err) => {
        toast.error(err.message || "Could not get GPS location.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: VisitAttachment[] = [];
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entityType", "field_visit");
        if (editingId) fd.append("entityId", editingId);
        const res = await fetch("/api/uploads", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Failed to upload ${file.name}`);
        }
        uploaded.push({
          name: data.file.name,
          url: data.file.url,
          mimeType: data.file.mimeType,
          size: data.file.size,
          category: uploadCategory,
        });
      }
      setForm((f) => ({ ...f, attachments: [...f.attachments, ...uploaded] }));
      toast.success(`Uploaded ${uploaded.length} file${uploaded.length === 1 ? "" : "s"}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeAttachment = (index: number) => {
    setForm((f) => ({ ...f, attachments: f.attachments.filter((_, i) => i !== index) }));
  };

  const handleSubmitVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.entityName.trim()) {
      toast.error("Please enter a Lead or Customer name.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        entityType: form.entityType,
        entityId: form.entityId || null,
        entityName: form.entityName.trim(),
        salespersonId: form.salespersonId || currentUserId,
        location: form.location.trim() || null,
        latitude: form.latitude.trim() ? Number(form.latitude) : null,
        longitude: form.longitude.trim() ? Number(form.longitude) : null,
        status: modalMode === "checkout" ? "Completed" : form.status,
        outcome: form.outcome || null,
        comments: form.comments.trim() || null,
        attachments: form.attachments,
      };

      let res: Response;
      if (modalMode === "create") {
        res = await fetch("/api/field-sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch("/api/field-sales", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingId,
            action: modalMode === "checkout" ? "check_out" : undefined,
            ...payload,
          }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save visit.");

      toast.success(
        modalMode === "create"
          ? "Checked in successfully."
          : modalMode === "checkout"
            ? "Checked out and visit completed."
            : "Visit updated."
      );
      setModalOpen(false);
      await loadVisits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save visit.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskVisit) return;
    setCreatingTask(true);
    try {
      const res = await fetch("/api/field-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_follow_up",
          visitId: taskVisit.id,
          title: taskForm.title.trim(),
          dueDate: taskForm.dueDate || undefined,
          priority: taskForm.priority,
          assignedToId: taskForm.assignedToId || undefined,
          description: taskForm.description.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create follow-up task.");
      toast.success(`Follow-up task "${data.task?.title || taskForm.title}" created.`);
      setTaskModalOpen(false);
      setTaskVisit(null);
      await loadVisits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create follow-up task.");
    } finally {
      setCreatingTask(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/field-sales?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete visit.");
      toast.success("Visit deleted.");
      await loadVisits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete visit.");
    } finally {
      setDeletingId(null);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `field-sales-visits-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Entity Name",
        "Entity Type",
        "Salesperson",
        "Status",
        "Outcome",
        "Location",
        "Latitude",
        "Longitude",
        "Check-In",
        "Check-Out",
        "Duration",
        "Attachments",
        "Follow-Up Task",
        "Comments",
      ],
      visits.map((v) => [
        v.entityName,
        v.entityType,
        v.salespersonName || "",
        v.status,
        v.outcome || "",
        v.location || "",
        v.latitude ?? "",
        v.longitude ?? "",
        formatDate(v.checkInAt, true),
        v.checkOutAt ? formatDate(v.checkOutAt, true) : "",
        calcDuration(v.checkInAt, v.checkOutAt),
        v.attachments.length,
        v.followUpTask ? `${v.followUpTask.title} (${v.followUpTask.status})` : "",
        v.comments || "",
      ])
    );
    toast.success("Exported visits CSV.");
  };

  const pendingFollowUpVisits = useMemo(
    () =>
      visits.filter(
        (v) =>
          (v.outcome === "Follow-Up Needed" && !v.followUpTaskId) ||
          (v.followUpTask && v.followUpTask.status !== "Complete")
      ),
    [visits]
  );

  const maxOutcomeCount = useMemo(
    () => Math.max(1, ...summary.byOutcome.map((x) => x.count)),
    [summary.byOutcome]
  );

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />

      <PageHeader
        title="Field Sales Visits"
        subtitle="Track check-ins, GPS locations, visit outcomes, documents, and follow-ups"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={exportCsv} disabled={visits.length === 0}>
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </Button>
            <Button variant="primary" size="sm" onClick={openCheckInModal}>
              <Plus className="h-3.5 w-3.5" />
              Check In
            </Button>
          </>
        }
      />

      <div className="mx-auto max-w-[1400px] space-y-4 p-4 sm:p-6">
        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#6E6E77]">
              <span>Total Visits</span>
              <MapPin className="h-3.5 w-3.5 text-[#9B9BA3]" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tracking-tight text-[#171717] tabular-nums">
              {summary.totalVisits}
            </div>
          </Card>
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#6E6E77]">
              <span>Currently Checked In</span>
              <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tracking-tight text-[#1D4ED8] tabular-nums">
              {summary.checkedIn}
            </div>
          </Card>
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#6E6E77]">
              <span>Completed</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tracking-tight text-[#15803D] tabular-nums">
              {summary.completed}
            </div>
          </Card>
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#6E6E77]">
              <span>Pending Follow-Ups</span>
              <AlertCircle className="h-3.5 w-3.5 text-[#B45309]" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tracking-tight text-[#B45309] tabular-nums">
              {summary.pendingFollowUps}
            </div>
          </Card>
        </div>

        {/* Tabs + Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            active={tab}
            onChange={(k) => setTab(k as "visits" | "reports")}
            tabs={[
              { key: "visits", label: "Visits", count: summary.totalVisits },
              { key: "reports", label: "Manager Reports", count: summary.bySalesperson.length },
            ]}
          />
          {hasFilters && (
            <Button variant="ghost" size="xs" onClick={clearFilters}>
              <X className="h-3 w-3" /> Clear filters
            </Button>
          )}
        </div>

        <Card className="p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9B9BA3]" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search client, rep, location, notes..."
                className="pl-8"
              />
            </div>
            <Select
              aria-label="Filter by salesperson"
              value={salespersonFilter}
              onChange={(e) => setSalespersonFilter(e.target.value)}
            >
              <option value="">All Salespeople</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by entity type"
              value={entityTypeFilter}
              onChange={(e) => setEntityTypeFilter(e.target.value)}
            >
              <option value="">All Types</option>
              <option value="lead">Lead</option>
              <option value="customer">Customer</option>
            </Select>
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="Checked In">Checked In</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Select
              aria-label="Filter by outcome"
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
            >
              <option value="">All Outcomes</option>
              {OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
            <div className="flex gap-1.5">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-w-0 flex-1 px-1.5 text-xs"
              />
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-w-0 flex-1 px-1.5 text-xs"
              />
            </div>
          </div>
        </Card>

        {tab === "visits" ? (
          <Card className="overflow-hidden">
            {loading ? (
              <TableSkeleton rows={6} cols={6} />
            ) : visits.length === 0 ? (
              <EmptyState
                icon={<MapPin className="h-5 w-5" />}
                title={hasFilters ? "No matching field visits" : "No field visits recorded yet"}
                description={
                  hasFilters
                    ? "Try adjusting your search or filter criteria."
                    : "Check in to start tracking client visits, GPS coordinates, photos, and follow-ups."
                }
                action={
                  <Button variant="primary" size="sm" onClick={openCheckInModal}>
                    <Plus className="h-3.5 w-3.5" /> Log First Check-In
                  </Button>
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#FAFAFB] text-[11.5px] font-medium text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5">Client / Lead</th>
                        <th className="px-4 py-2.5">Salesperson</th>
                        <th className="px-4 py-2.5">Location &amp; GPS</th>
                        <th className="px-4 py-2.5">Check-In / Out</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Outcome</th>
                        <th className="px-4 py-2.5">Docs / Task</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F1F3]">
                      {pagedVisits.map((v) => {
                        const hasGps = v.latitude !== null && v.longitude !== null;
                        return (
                          <tr key={v.id} className="hover:bg-[#FAFAFB] transition-colors align-top">
                            <td className="px-4 py-3">
                              <div className="font-medium text-[#171717]">{v.entityName}</div>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <Badge tone={v.entityType === "customer" ? "blue" : "neutral"}>
                                  {v.entityType === "customer" ? "Customer" : "Lead"}
                                </Badge>
                                {v.comments && (
                                  <span
                                    className="max-w-[200px] truncate text-[11.5px] text-[#6E6E77]"
                                    title={v.comments}
                                  >
                                    {v.comments}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#4B4B50]">
                              {v.salespersonName || "—"}
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-[#171717]">{v.location || "—"}</div>
                              {hasGps && (
                                <a
                                  href={`https://maps.google.com/?q=${v.latitude},${v.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#1D4ED8] hover:underline"
                                >
                                  <LocateFixed className="h-3 w-3" />
                                  {v.latitude?.toFixed(4)}, {v.longitude?.toFixed(4)}
                                </a>
                              )}
                            </td>
                            <td className="px-4 py-3 tabular-nums text-[12px] text-[#4B4B50]">
                              <div>{formatDate(v.checkInAt, true)}</div>
                              <div className="text-[11px] text-[#6E6E77]">
                                {v.checkOutAt
                                  ? `Out: ${formatDate(v.checkOutAt, true)} (${calcDuration(v.checkInAt, v.checkOutAt)})`
                                  : "In progress"}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={statusTone(v.status)}>{v.status}</Badge>
                            </td>
                            <td className="px-4 py-3">
                              {v.outcome ? (
                                <Badge tone={outcomeTone(v.outcome)}>{v.outcome}</Badge>
                              ) : (
                                <span className="text-xs text-[#9B9BA3]">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1">
                                {v.attachments.length > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[11.5px] text-[#4B4B50]">
                                    <Paperclip className="h-3 w-3 text-[#6E6E77]" />
                                    {v.attachments.length} file{v.attachments.length === 1 ? "" : "s"}
                                  </span>
                                )}
                                {v.followUpTask ? (
                                  <Link
                                    href="/tasks"
                                    className="inline-flex items-center gap-1 text-[11.5px] text-[#15803D] hover:underline"
                                    title={v.followUpTask.title}
                                  >
                                    <ListTodo className="h-3 w-3" />
                                    <span className="max-w-[130px] truncate">{v.followUpTask.status}</span>
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openFollowUpModal(v)}
                                    className="inline-flex w-fit items-center gap-1 text-[11.5px] font-medium text-[#1D4ED8] hover:underline"
                                  >
                                    <ListTodo className="h-3 w-3" /> + Follow-Up
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                {v.status === "Checked In" && (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => openEditModal(v, "checkout")}
                                  >
                                    <LogOut className="h-3 w-3" /> Check Out
                                  </Button>
                                )}
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  aria-label={`Edit visit for ${v.entityName}`}
                                  onClick={() => openEditModal(v, "edit")}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  aria-label={`Delete visit for ${v.entityName}`}
                                  loading={deletingId === v.id}
                                  onClick={() => handleDelete(v.id)}
                                  className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile card list */}
                <div className="divide-y divide-[#E8E8EC] md:hidden">
                  {pagedVisits.map((v) => {
                    const hasGps = v.latitude !== null && v.longitude !== null;
                    return (
                      <div key={v.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#171717] text-[14px]">
                              {v.entityName}
                            </div>
                            <div className="mt-0.5 text-xs text-[#6E6E77]">
                              {v.salespersonName || "Unassigned"} ·{" "}
                              {v.entityType === "customer" ? "Customer" : "Lead"}
                            </div>
                          </div>
                          <Badge tone={statusTone(v.status)}>{v.status}</Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B4B50]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#9B9BA3]" />
                            {formatDate(v.checkInAt, true)}
                          </span>
                          {v.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[#9B9BA3]" />
                              {v.location}
                            </span>
                          )}
                          {hasGps && (
                            <a
                              href={`https://maps.google.com/?q=${v.latitude},${v.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#1D4ED8]"
                            >
                              <LocateFixed className="h-3 w-3" /> Map
                            </a>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {v.outcome && (
                            <Badge tone={outcomeTone(v.outcome)}>{v.outcome}</Badge>
                          )}
                          {v.attachments.length > 0 && (
                            <Badge tone="neutral">
                              <Paperclip className="mr-1 h-3 w-3" />
                              {v.attachments.length} file{v.attachments.length === 1 ? "" : "s"}
                            </Badge>
                          )}
                          {v.followUpTask && (
                            <Link href="/tasks">
                              <Badge tone="green">Task: {v.followUpTask.status}</Badge>
                            </Link>
                          )}
                        </div>

                        {v.comments && (
                          <p className="text-xs text-[#6E6E77] line-clamp-2">{v.comments}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {v.status === "Checked In" && (
                            <Button
                              size="sm"
                              variant="primary"
                              className="flex-1"
                              onClick={() => openEditModal(v, "checkout")}
                            >
                              <LogOut className="h-3.5 w-3.5" /> Check Out
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openEditModal(v, "edit")}
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          {!v.followUpTask && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openFollowUpModal(v)}
                            >
                              <ListTodo className="h-3.5 w-3.5" /> Follow-Up
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={deletingId === v.id}
                            onClick={() => handleDelete(v.id)}
                            className="text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Pagination
                  page={page}
                  pageSize={PAGE_SIZE}
                  total={visits.length}
                  onChange={setPage}
                />
              </>
            )}
          </Card>
        ) : (
          /* Manager Reports Tab */
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Outcomes Breakdown */}
              <Card className="p-4 lg:col-span-1">
                <div className="mb-3 flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#6E6E77]" />
                  <h2 className="text-[13.5px] font-semibold text-[#171717]">
                    Outcomes Breakdown
                  </h2>
                </div>
                {summary.byOutcome.length === 0 ? (
                  <p className="text-xs text-[#6E6E77]">No visit data for selected filters.</p>
                ) : (
                  <div className="space-y-3">
                    {summary.byOutcome.map((item) => {
                      const pct = summary.totalVisits
                        ? Math.round((item.count / summary.totalVisits) * 100)
                        : 0;
                      const width = Math.max(4, Math.round((item.count / maxOutcomeCount) * 100));
                      return (
                        <div key={item.outcome} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#171717]">{item.outcome}</span>
                            <span className="tabular-nums text-[#6E6E77]">
                              {item.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F1F3]">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                item.outcome === "Closed Won" && "bg-[#16A34A]",
                                item.outcome === "Interested" && "bg-[#7C3AED]",
                                item.outcome === "Follow-Up Needed" && "bg-[#D97706]",
                                item.outcome === "Not Interested" && "bg-[#DC2626]",
                                (item.outcome === "No Response" || item.outcome === "Unrecorded") &&
                                  "bg-[#9B9BA3]"
                              )}
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Pending Follow-Ups */}
              <Card className="p-4 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-[#B45309]" />
                    <h2 className="text-[13.5px] font-semibold text-[#171717]">
                      Pending Follow-Ups
                    </h2>
                  </div>
                  <Badge tone="amber">{pendingFollowUpVisits.length} pending</Badge>
                </div>
                {pendingFollowUpVisits.length === 0 ? (
                  <p className="text-xs text-[#6E6E77]">
                    All visits are up to date with no open follow-ups.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1F1F3]">
                    {pendingFollowUpVisits.slice(0, 12).map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[#171717] truncate">{v.entityName}</div>
                          <div className="text-[#6E6E77]">
                            {v.salespersonName || "Unassigned"} · {formatDate(v.checkInAt)}
                            {v.location ? ` · ${v.location}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {v.followUpTask ? (
                            <Link href="/tasks">
                              <Badge tone="amber">Task: {v.followUpTask.status}</Badge>
                            </Link>
                          ) : (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => openFollowUpModal(v)}
                            >
                              <ListTodo className="h-3 w-3" /> Create Task
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Salesperson Summary Table */}
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-[#E8E8EC] px-4 py-3">
                <Users className="h-4 w-4 text-[#6E6E77]" />
                <h2 className="text-[13.5px] font-semibold text-[#171717]">
                  Salesperson Summary
                </h2>
              </div>
              {summary.bySalesperson.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6E6E77]">
                  No salesperson activity for the current filter range.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#FAFAFB] text-[11.5px] font-medium text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5">Salesperson</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Checked In</th>
                        <th className="px-4 py-2.5 text-right">Completed</th>
                        <th className="px-4 py-2.5 text-right">Interested</th>
                        <th className="px-4 py-2.5 text-right">Follow-Up Needed</th>
                        <th className="px-4 py-2.5 text-right">Closed Won</th>
                        <th className="px-4 py-2.5 text-right">Pending Tasks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F1F3]">
                      {summary.bySalesperson.map((row) => (
                        <tr key={row.salespersonId} className="hover:bg-[#FAFAFB]">
                          <td className="px-4 py-2.5 font-medium text-[#171717]">
                            <button
                              type="button"
                              onClick={() => {
                                setSalespersonFilter(row.salespersonId);
                                setTab("visits");
                              }}
                              className="hover:underline"
                            >
                              {row.salespersonName}
                            </button>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                            {row.total}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#1D4ED8]">
                            {row.checkedIn}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#15803D]">
                            {row.completed}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#6D28D9]">
                            {row.interested}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#B45309]">
                            {row.followUpNeeded}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#15803D]">
                            {row.closedWon}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {row.pendingFollowUps > 0 ? (
                              <Badge tone="amber">{row.pendingFollowUps}</Badge>
                            ) : (
                              <span className="text-[#9B9BA3]">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Check-In / Edit / Check-Out Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          modalMode === "create"
            ? "Check In — New Field Visit"
            : modalMode === "checkout"
              ? "Check Out & Complete Visit"
              : "Edit Field Visit"
        }
        size="lg"
      >
        <form onSubmit={handleSubmitVisit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Entity Type" required>
              <Select
                value={form.entityType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    entityType: e.target.value,
                    entityId: "",
                  }))
                }
              >
                <option value="lead">Lead</option>
                <option value="customer">Customer</option>
              </Select>
            </Field>
            <Field label={form.entityType === "customer" ? "Select Existing Customer" : "Select Existing Lead"}>
              <Select
                value={form.entityId}
                onChange={(e) => handleEntitySelect(e.target.value)}
              >
                <option value="">— Optional quick pick —</option>
                {form.entityType === "customer"
                  ? customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company}
                        {c.billingCity ? ` (${c.billingCity})` : ""}
                      </option>
                    ))
                  : leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                        {l.company ? ` — ${l.company}` : ""}
                      </option>
                    ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Client / Lead Name" required>
              <Input
                value={form.entityName}
                onChange={(e) => setForm((f) => ({ ...f, entityName: e.target.value }))}
                placeholder="e.g. Acme Logistics Pvt Ltd"
                required
              />
            </Field>
            <Field label="Salesperson">
              <Select
                value={form.salespersonId}
                onChange={(e) => setForm((f) => ({ ...f, salespersonId: e.target.value }))}
              >
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Location / Address">
            <Input
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="Office, industrial park, city..."
            />
          </Field>

          <div className="rounded-lg border border-[#E8E8EC] bg-[#FAFAFB] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#4B4B50]">
                GPS Coordinates (Optional)
              </span>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                loading={locating}
                onClick={captureGps}
              >
                <LocateFixed className="h-3.5 w-3.5" /> Capture Current GPS
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                step="any"
                value={form.latitude}
                onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))}
                placeholder="Latitude"
              />
              <Input
                type="number"
                step="any"
                value={form.longitude}
                onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))}
                placeholder="Longitude"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Status">
              <Select
                value={modalMode === "checkout" ? "Completed" : form.status}
                disabled={modalMode === "checkout"}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="Checked In">Checked In</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </Select>
            </Field>
            <Field label="Outcome">
              <Select
                value={form.outcome}
                onChange={(e) => setForm((f) => ({ ...f, outcome: e.target.value }))}
              >
                <option value="">— Select outcome —</option>
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Visit Notes &amp; Comments">
            <Textarea
              rows={3}
              value={form.comments}
              onChange={(e) => setForm((f) => ({ ...f, comments: e.target.value }))}
              placeholder="Meeting summary, client requirements, next steps..."
            />
          </Field>

          {/* Attachments Upload */}
          <div className="space-y-2 rounded-lg border border-[#E8E8EC] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#4B4B50]">
                Photos, Visiting Cards &amp; PDFs
              </span>
              <div className="flex items-center gap-2">
                <Select
                  aria-label="Attachment category"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="h-7 w-auto text-xs"
                >
                  {ATTACHMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files)}
                />
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  loading={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" /> Upload
                </Button>
              </div>
            </div>

            {form.attachments.length === 0 ? (
              <p className="text-[11.5px] text-[#9B9BA3]">
                No files attached yet. Upload site photos, visiting cards, or signed PDFs.
              </p>
            ) : (
              <ul className="divide-y divide-[#F1F1F3]">
                {form.attachments.map((att, idx) => {
                  const isImg = att.mimeType?.startsWith("image/");
                  return (
                    <li key={`${att.url}-${idx}`} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-w-0 flex-1 items-center gap-2 text-[#171717] hover:underline"
                      >
                        {isImg ? (
                          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#6E6E77]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#6E6E77]" />
                        )}
                        <span className="truncate">{att.name}</span>
                        {att.category && <Badge tone="neutral">{att.category}</Badge>}
                        <span className="shrink-0 text-[11px] text-[#9B9BA3]">
                          {formatBytes(att.size)}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-[#9B9BA3]" />
                      </a>
                      <button
                        type="button"
                        onClick={() => removeAttachment(idx)}
                        aria-label={`Remove ${att.name}`}
                        className="rounded p-1 text-[#9B9BA3] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {modalMode === "create"
                ? "Confirm Check-In"
                : modalMode === "checkout"
                  ? "Confirm Check-Out"
                  : "Save Changes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Follow-Up Task Modal */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title="Create Follow-Up Task"
        size="md"
      >
        <form onSubmit={handleCreateFollowUp} className="space-y-3.5">
          {taskVisit && (
            <div className="rounded-md border border-[#E8E8EC] bg-[#FAFAFB] px-3 py-2 text-xs text-[#4B4B50]">
              Linked to visit: <strong className="text-[#171717]">{taskVisit.entityName}</strong> (
              {formatDate(taskVisit.checkInAt, true)})
            </div>
          )}
          <Field label="Task Title" required>
            <Input
              value={taskForm.title}
              onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
              required
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Due Date">
              <Input
                type="date"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </Field>
            <Field label="Priority">
              <Select
                value={taskForm.priority}
                onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </Select>
            </Field>
          </div>
          <Field label="Assign To">
            <Select
              value={taskForm.assignedToId}
              onChange={(e) => setTaskForm((f) => ({ ...f, assignedToId: e.target.value }))}
            >
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description">
            <Textarea
              rows={3}
              value={taskForm.description}
              onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
            />
          </Field>
          <div className="flex items-center justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setTaskModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creatingTask}>
              <ListTodo className="h-3.5 w-3.5" /> Create Task
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
