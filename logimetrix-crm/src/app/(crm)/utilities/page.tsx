"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Megaphone,
  Upload,
  Copy,
  Check,
  Trash2,
  Printer,
  Download,
  FileText,
  Edit2,
  Search,
  Calendar as CalendarIcon,
  FolderOpen,
  ShieldAlert,
} from "lucide-react";
import {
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
  Badge,
  statusTone,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { cn, formatCurrency, formatDate, downloadCsv } from "@/lib/format";

const ENTITY_FILTERS = [
  { key: "event", label: "Events", color: "#171717" },
  { key: "task", label: "Tasks", color: "#2563EB" },
  { key: "project", label: "Projects", color: "#7C3AED" },
  { key: "invoice", label: "Invoices", color: "#DC2626" },
  { key: "estimate", label: "Estimates", color: "#D97706" },
  { key: "proposal", label: "Proposals", color: "#0891B2" },
  { key: "contract", label: "Contracts", color: "#059669" },
  { key: "reminder", label: "Reminders", color: "#EA580C" },
];

const EVENT_COLORS = ["#171717", "#2563EB", "#7C3AED", "#059669", "#D97706", "#DC2626", "#0891B2"];

interface CalendarItem {
  id: string;
  type: string;
  title: string;
  description: string | null;
  date: string;
  endAt: string | null;
  color: string;
  isPublic: boolean;
  reminderMin: number | null;
  href: string | null;
  editable: boolean;
}

interface Announcement {
  id: string;
  name: string;
  message: string;
  showToStaff: boolean;
  showName: boolean;
  createdAt: string;
}

interface AttachmentRow {
  id: string;
  entityType: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy?: { name: string; email: string } | null;
}

interface ActivityRow {
  id: string;
  action: string;
  module: string;
  description: string;
  userEmail: string | null;
  ipAddress: string | null;
  createdAt: string;
  user?: { name: string; email: string } | null;
}

interface BulkRecord {
  id: string;
  number?: string;
  subject?: string;
  status: string;
  total?: number;
  value?: number;
  currency: string;
  createdAt: string;
  customer?: { company: string } | null;
}

function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UtilitiesPage() {
  const toast = useToast();
  const [tab, setTab] = useState("calendar");
  const [error, setError] = useState<string | null>(null);

  // Calendar state
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [enabledEntities, setEnabledEntities] = useState<string[]>(ENTITY_FILTERS.map((e) => e.key));
  const [calItems, setCalItems] = useState<CalendarItem[]>([]);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState({
    title: "",
    description: "",
    color: "#171717",
    isPublic: true,
    startAt: "",
    endAt: "",
    reminderMin: "",
  });

  // Announcements state
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annForm, setAnnForm] = useState({
    name: "",
    message: "",
    showToStaff: true,
    showName: true,
  });

  // Media state
  const [media, setMedia] = useState<AttachmentRow[]>([]);
  const [mediaSearch, setMediaSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const mediaFileRef = useRef<HTMLInputElement>(null);

  // Bulk export state
  const [bulkType, setBulkType] = useState<"invoices" | "estimates" | "proposals" | "contracts">("invoices");
  const [bulkData, setBulkData] = useState<{
    invoices: BulkRecord[];
    estimates: BulkRecord[];
    proposals: BulkRecord[];
    contracts: BulkRecord[];
  }>({ invoices: [], estimates: [], proposals: [], contracts: [] });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Activity state
  const [logs, setLogs] = useState<ActivityRow[]>([]);
  const [actAction, setActAction] = useState("");
  const [actSearch, setActSearch] = useState("");

  const fetchCalendar = useCallback(async () => {
    const start = new Date(cursor.getFullYear(), cursor.getMonth(), -6);
    const end = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 14);
    const params = new URLSearchParams({
      tab: "calendar",
      start: start.toISOString(),
      end: end.toISOString(),
      entities: enabledEntities.join(","),
    });
    const res = await fetch(`/api/utilities?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load calendar.");
    setCalItems(data.items || []);
  }, [cursor, enabledEntities]);

  const fetchAnnouncements = useCallback(async () => {
    const res = await fetch("/api/utilities?tab=announcements");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load announcements.");
    setAnnouncements(data.announcements || []);
  }, []);

  const fetchMedia = useCallback(async () => {
    const params = new URLSearchParams({ tab: "media" });
    if (mediaSearch.trim()) params.set("search", mediaSearch.trim());
    const res = await fetch(`/api/utilities?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load media library.");
    setMedia(data.attachments || []);
  }, [mediaSearch]);

  const fetchBulk = useCallback(async () => {
    const res = await fetch("/api/utilities?tab=bulk");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load bulk records.");
    setBulkData({
      invoices: data.invoices || [],
      estimates: data.estimates || [],
      proposals: data.proposals || [],
      contracts: data.contracts || [],
    });
  }, []);

  const fetchActivity = useCallback(async () => {
    const params = new URLSearchParams({ tab: "activity", limit: "150" });
    if (actAction) params.set("action", actAction);
    if (actSearch.trim()) params.set("search", actSearch.trim());
    const res = await fetch(`/api/utilities?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load activity log.");
    setLogs(data.logs || []);
  }, [actAction, actSearch]);

  useEffect(() => {
    setError(null);
    const run = async () => {
      try {
        if (tab === "calendar") await fetchCalendar();
        else if (tab === "announcements") await fetchAnnouncements();
        else if (tab === "media") await fetchMedia();
        else if (tab === "bulk") await fetchBulk();
        else if (tab === "activity") await fetchActivity();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load data.");
      }
    };
    run();
  }, [tab, fetchCalendar, fetchAnnouncements, fetchMedia, fetchBulk, fetchActivity]);

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      days.push(new Date(year, month, 1 - startWeekday + i));
    }
    return days;
  }, [cursor]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of calItems) {
      const d = new Date(item.date);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [calItems]);

  function openNewEvent(date?: Date) {
    const base = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10, 0) : new Date();
    setEditingEventId(null);
    setEventForm({
      title: "",
      description: "",
      color: "#171717",
      isPublic: true,
      startAt: toLocalInput(base.toISOString()),
      endAt: "",
      reminderMin: "15",
    });
    setEventModalOpen(true);
  }

  function openEditEvent(item: CalendarItem) {
    if (!item.editable) return;
    setEditingEventId(item.id);
    setEventForm({
      title: item.title,
      description: item.description || "",
      color: item.color || "#171717",
      isPublic: item.isPublic,
      startAt: toLocalInput(item.date),
      endAt: toLocalInput(item.endAt),
      reminderMin: item.reminderMin !== null && item.reminderMin !== undefined ? String(item.reminderMin) : "",
    });
    setEventModalOpen(true);
  }

  async function saveEvent(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        type: "event",
        ...(editingEventId ? { id: editingEventId } : {}),
        title: eventForm.title,
        description: eventForm.description,
        color: eventForm.color,
        isPublic: eventForm.isPublic,
        startAt: eventForm.startAt ? new Date(eventForm.startAt).toISOString() : "",
        endAt: eventForm.endAt ? new Date(eventForm.endAt).toISOString() : null,
        reminderMin: eventForm.reminderMin ? Number(eventForm.reminderMin) : null,
      };
      const res = await fetch("/api/utilities", {
        method: editingEventId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save event.");
      setEventModalOpen(false);
      toast.success(editingEventId ? "Event updated." : "Event created.");
      await fetchCalendar();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save event.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function deleteEvent() {
    if (!editingEventId || !confirm("Delete this calendar event?")) return;
    try {
      const res = await fetch(`/api/utilities?type=event&id=${encodeURIComponent(editingEventId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete event.");
      setEventModalOpen(false);
      toast.success("Event deleted.");
      await fetchCalendar();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete event.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function saveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/utilities", {
        method: editingAnnId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "announcement",
          ...(editingAnnId ? { id: editingAnnId } : {}),
          ...annForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save announcement.");
      setAnnModalOpen(false);
      toast.success(editingAnnId ? "Announcement updated." : "Announcement created.");
      await fetchAnnouncements();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save announcement.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function deleteAnnouncement(id: string) {
    if (!confirm("Delete this announcement?")) return;
    try {
      const res = await fetch(`/api/utilities?type=announcement&id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete announcement.");
      }
      toast.success("Announcement deleted.");
      await fetchAnnouncements();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete announcement.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entityType", "media");
        const res = await fetch("/api/uploads", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Failed to upload ${file.name}`);
      }
      toast.success(`${files.length} file${files.length === 1 ? "" : "s"} uploaded.`);
      await fetchMedia();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function deleteMedia(id: string) {
    if (!confirm("Delete this file permanently?")) return;
    const res = await fetch(`/api/uploads?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      const msg = data.error || "Failed to delete file.";
      setError(msg);
      toast.error(msg);
      return;
    }
    toast.success("File deleted.");
    await fetchMedia();
  }

  function copyLink(att: AttachmentRow) {
    const fullUrl = `${window.location.origin}${att.fileUrl}`;
    navigator.clipboard.writeText(fullUrl).catch(() => {});
    setCopiedId(att.id);
    toast.info("File link copied.");
    setTimeout(() => setCopiedId(null), 1500);
  }

  const bulkRows = bulkData[bulkType] || [];
  const allBulkSelected = bulkRows.length > 0 && selectedIds.length === bulkRows.length;

  function handleExportBulkCsv() {
    const selected = bulkRows.filter((r) => selectedIds.includes(r.id));
    if (selected.length === 0) return;
    downloadCsv(
      `logimetrix-${bulkType}.csv`,
      ["Number/Subject", "Customer", "Status", "Amount", "Currency", "Created"],
      selected.map((r) => [
        r.number || r.subject || r.id,
        r.customer?.company || "—",
        r.status,
        r.total ?? r.value ?? 0,
        r.currency,
        formatDate(r.createdAt),
      ])
    );
  }

  const today = new Date();

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const t = p.get("tab");
    if (t && ["calendar", "announcements", "media", "bulk", "activity"].includes(t)) {
      setTab(t);
    }
    if (p.get("new") === "1" && (!t || t === "calendar")) {
      openNewEvent();
    }
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <div className="print:hidden">
        <PageHeader
          title="Utilities"
          subtitle="Calendar, announcements, media library, bulk export & activity audit"
          actions={
            <Tabs
              active={tab}
              onChange={(k) => {
                setTab(k);
                setSelectedIds([]);
              }}
              tabs={[
                { key: "calendar", label: "Calendar" },
                { key: "announcements", label: "Announcements" },
                { key: "media", label: "Media Library" },
                { key: "bulk", label: "Bulk Export" },
                { key: "activity", label: "Activity Log" },
              ]}
            />
          }
        />
      </div>

      <div className="px-6 py-5 space-y-4">
        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* 1. CALENDAR */}
        {tab === "calendar" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="xs"
                  aria-label="Previous month"
                  onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="min-w-[140px] text-center text-sm font-medium text-[#171717]">
                  {cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                </span>
                <Button
                  variant="secondary"
                  size="xs"
                  aria-label="Next month"
                  onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
                >
                  Today
                </Button>
              </div>
              <Button variant="primary" size="sm" onClick={() => openNewEvent()}>
                <Plus className="h-3.5 w-3.5" /> New Event
              </Button>
            </div>

            {/* Entity filters */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ENTITY_FILTERS.map((ef) => {
                const active = enabledEntities.includes(ef.key);
                return (
                  <button
                    key={ef.key}
                    onClick={() =>
                      setEnabledEntities((prev) =>
                        active ? prev.filter((k) => k !== ef.key) : [...prev, ef.key]
                      )
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      active
                        ? "border-[#171717]/20 bg-white text-[#171717]"
                        : "border-[#E8E8EC] bg-[#F4F4F5] text-[#6E6E77]"
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? ef.color : "#A3A3A3" }}
                    />
                    {ef.label}
                  </button>
                );
              })}
            </div>

            {/* Month Grid */}
            <Card className="overflow-hidden">
              <div className="grid grid-cols-7 border-b border-[#E8E8EC] bg-[#F7F7F8]">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div
                    key={d}
                    className="px-2 py-2 text-center text-[11px] font-medium text-[#6E6E77]"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {calendarDays.map((day, idx) => {
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const isToday =
                    day.getDate() === today.getDate() &&
                    day.getMonth() === today.getMonth() &&
                    day.getFullYear() === today.getFullYear();
                  const key = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
                  const dayItems = itemsByDate.get(key) || [];
                  return (
                    <div
                      key={idx}
                      onClick={() => openNewEvent(day)}
                      className={cn(
                        "min-h-[98px] cursor-pointer border-b border-r border-[#F0F0F0] p-1.5 transition-colors hover:bg-[#F7F7F8]",
                        !inMonth && "bg-[#FBFBFB] text-[#A3A3A3]"
                      )}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={cn(
                            "inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium tabular-nums",
                            isToday ? "bg-[#171717] text-white" : inMonth ? "text-[#171717]" : "text-[#A3A3A3]"
                          )}
                        >
                          {day.getDate()}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {dayItems.slice(0, 3).map((item) =>
                          item.href && !item.editable ? (
                            <Link
                              key={item.id}
                              href={item.href}
                              onClick={(e) => e.stopPropagation()}
                              className="block truncate rounded px-1.5 py-0.5 text-[10px] font-medium text-white"
                              style={{ backgroundColor: item.color }}
                              title={item.title}
                            >
                              {item.title}
                            </Link>
                          ) : (
                            <button
                              key={item.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditEvent(item);
                              }}
                              className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium text-white"
                              style={{ backgroundColor: item.color }}
                              title={item.title}
                            >
                              {item.title}
                            </button>
                          )
                        )}
                        {dayItems.length > 3 && (
                          <div className="text-[10px] text-[#6E6E77] px-1 tabular-nums">
                            +{dayItems.length - 3} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        )}

        {/* 2. ANNOUNCEMENTS */}
        {tab === "announcements" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingAnnId(null);
                  setAnnForm({ name: "", message: "", showToStaff: true, showName: true });
                  setAnnModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New Announcement
              </Button>
            </div>

            {announcements.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Megaphone className="h-5 w-5" />}
                  title="No announcements"
                  description="Broadcast important internal notices to staff."
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => (
                  <Card key={a.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-medium text-[#171717]">{a.name}</h3>
                          <Badge tone={a.showToStaff ? "green" : "neutral"}>
                            {a.showToStaff ? "Visible to staff" : "Hidden"}
                          </Badge>
                        </div>
                        <p className="text-[13px] text-[#525252] whitespace-pre-wrap">{a.message}</p>
                        <p className="text-[11px] text-[#6E6E77] tabular-nums">
                          Posted {formatDate(a.createdAt, true)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="xs"
                          aria-label="Edit announcement"
                          onClick={() => {
                            setEditingAnnId(a.id);
                            setAnnForm({
                              name: a.name,
                              message: a.message,
                              showToStaff: a.showToStaff,
                              showName: a.showName,
                            });
                            setAnnModalOpen(true);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="xs" aria-label="Delete announcement" onClick={() => deleteAnnouncement(a.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. MEDIA LIBRARY */}
        {tab === "media" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
                <Input
                  placeholder="Search files..."
                  value={mediaSearch}
                  onChange={(e) => setMediaSearch(e.target.value)}
                  className="pl-8"
                />
              </div>
              <div>
                <input
                  ref={mediaFileRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleMediaUpload}
                />
                <Button
                  variant="primary"
                  size="sm"
                  loading={uploading}
                  onClick={() => mediaFileRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" /> Upload File
                </Button>
              </div>
            </div>

            {media.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<FolderOpen className="h-5 w-5" />}
                  title="Media library is empty"
                  description="Upload images, PDFs, spreadsheets, or documents (up to 64 MB)."
                />
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {media.map((att) => {
                  const isImg =
                    att.mimeType.startsWith("image/") ||
                    /\.(png|jpe?g|gif|webp)$/i.test(att.fileUrl);
                  return (
                    <Card key={att.id} className="overflow-hidden flex flex-col">
                      <a
                        href={att.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-32 items-center justify-center bg-[#F5F5F5] border-b border-[#E8E8EC] overflow-hidden"
                      >
                        {isImg ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.fileUrl}
                            alt={att.fileName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FileText className="h-8 w-8 text-[#A3A3A3]" />
                        )}
                      </a>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <p className="truncate text-xs font-medium text-[#171717]" title={att.fileName}>
                            {att.fileName}
                          </p>
                          <p className="text-[11px] text-[#6E6E77] tabular-nums">
                            {formatBytes(att.sizeBytes)} · {att.entityType}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-[#F0F0F0]">
                          <Button variant="ghost" size="xs" onClick={() => copyLink(att)}>
                            {copiedId === att.id ? (
                              <>
                                <Check className="h-3 w-3 text-[#15803D]" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Link
                              </>
                            )}
                          </Button>
                          <Button variant="ghost" size="xs" aria-label={`Delete ${att.fileName}`} onClick={() => deleteMedia(att.id)}>
                            <Trash2 className="h-3 w-3 text-[#6E6E77] hover:text-[#DC2626]" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4. BULK PRINT / EXPORT */}
        {tab === "bulk" && (
          <div className="space-y-4">
            <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Select
                  value={bulkType}
                  onChange={(e) => {
                    setBulkType(e.target.value as typeof bulkType);
                    setSelectedIds([]);
                  }}
                  className="w-44"
                >
                  <option value="invoices">Invoices</option>
                  <option value="estimates">Estimates</option>
                  <option value="proposals">Proposals</option>
                  <option value="contracts">Contracts</option>
                </Select>
                <span className="text-xs text-[#6E6E77] tabular-nums">
                  {selectedIds.length} selected
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={selectedIds.length === 0}
                  onClick={handleExportBulkCsv}
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selectedIds.length === 0}
                  onClick={() => window.print()}
                >
                  <Printer className="h-3.5 w-3.5" /> Print Selected
                </Button>
              </div>
            </div>

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                    <tr>
                      <th className="w-10 px-4 py-2.5 print:hidden">
                        <input
                          type="checkbox"
                          checked={allBulkSelected}
                          onChange={(e) =>
                            setSelectedIds(e.target.checked ? bulkRows.map((r) => r.id) : [])
                          }
                        />
                      </th>
                      <th className="px-4 py-2.5">Reference</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {bulkRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-[#6E6E77]">
                          No {bulkType} found.
                        </td>
                      </tr>
                    ) : (
                      bulkRows.map((row) => {
                        const checked = selectedIds.includes(row.id);
                        return (
                          <tr
                            key={row.id}
                            className={cn(
                              "hover:bg-[#F7F7F8]",
                              !checked && "print:hidden"
                            )}
                          >
                            <td className="px-4 py-2.5 print:hidden">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, row.id]
                                      : prev.filter((id) => id !== row.id)
                                  )
                                }
                              />
                            </td>
                            <td className="px-4 py-2.5 font-medium text-[#171717]">
                              {row.number || row.subject}
                            </td>
                            <td className="px-4 py-2.5 text-[#525252]">
                              {row.customer?.company || "—"}
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge tone={statusTone(row.status)}>{row.status}</Badge>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#171717]">
                              {formatCurrency(row.total ?? row.value ?? 0, row.currency)}
                            </td>
                            <td className="px-4 py-2.5 text-[#6E6E77] tabular-nums">
                              {formatDate(row.createdAt)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* 5. ACTIVITY LOG */}
        {tab === "activity" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
                <Input
                  placeholder="Search description, email, or IP..."
                  value={actSearch}
                  onChange={(e) => setActSearch(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Select
                value={actAction}
                onChange={(e) => setActAction(e.target.value)}
                className="w-40"
              >
                <option value="">All actions</option>
                <option value="login">Login</option>
                <option value="login_failed">Failed login</option>
                <option value="create">Create</option>
                <option value="update">Update</option>
                <option value="delete">Delete</option>
                <option value="export">Export</option>
              </Select>
            </div>

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5">Timestamp</th>
                      <th className="px-4 py-2.5">User</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Module</th>
                      <th className="px-4 py-2.5">Description</th>
                      <th className="px-4 py-2.5">IP Address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {logs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#6E6E77]">
                          <ShieldAlert className="mx-auto mb-2 h-5 w-5 text-[#A3A3A3]" />
                          No activity logs match your filter.
                        </td>
                      </tr>
                    ) : (
                      logs.map((l) => (
                        <tr key={l.id} className="hover:bg-[#F7F7F8]">
                          <td className="px-4 py-2 text-[#6E6E77] whitespace-nowrap tabular-nums">
                            {formatDate(l.createdAt, true)}
                          </td>
                          <td className="px-4 py-2 text-[#171717] whitespace-nowrap">
                            {l.user?.name || l.userEmail || "System"}
                          </td>
                          <td className="px-4 py-2">
                            <Badge
                              tone={
                                l.action === "login_failed" || l.action === "delete"
                                  ? "red"
                                  : l.action === "login"
                                  ? "green"
                                  : l.action === "create"
                                  ? "blue"
                                  : "neutral"
                              }
                            >
                              {l.action}
                            </Badge>
                          </td>
                          <td className="px-4 py-2 text-[#525252] whitespace-nowrap">{l.module}</td>
                          <td className="px-4 py-2 text-[#171717] max-w-md truncate">{l.description}</td>
                          <td className="px-4 py-2 text-[#6E6E77] font-mono tabular-nums whitespace-nowrap">
                            {l.ipAddress || "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Calendar Event Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEventId ? "Edit Event" : "New Calendar Event"}
        size="md"
      >
        <form onSubmit={saveEvent} className="space-y-3">
          <Field label="Title" required>
            <Input
              required
              value={eventForm.title}
              onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Start" required>
              <Input
                type="datetime-local"
                required
                value={eventForm.startAt}
                onChange={(e) => setEventForm((f) => ({ ...f, startAt: e.target.value }))}
              />
            </Field>
            <Field label="End">
              <Input
                type="datetime-local"
                value={eventForm.endAt}
                onChange={(e) => setEventForm((f) => ({ ...f, endAt: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Description">
            <Textarea
              rows={2}
              value={eventForm.description}
              onChange={(e) => setEventForm((f) => ({ ...f, description: e.target.value }))}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Reminder (minutes before)">
              <Input
                type="number"
                min={0}
                value={eventForm.reminderMin}
                onChange={(e) => setEventForm((f) => ({ ...f, reminderMin: e.target.value }))}
              />
            </Field>
            <Field label="Color">
              <div className="flex items-center gap-2 h-8">
                {EVENT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select color ${c}`}
                    onClick={() => setEventForm((f) => ({ ...f, color: c }))}
                    className={cn(
                      "h-5 w-5 rounded-full border-2",
                      eventForm.color === c ? "border-[#171717] scale-110" : "border-transparent"
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
            <input
              type="checkbox"
              checked={eventForm.isPublic}
              onChange={(e) => setEventForm((f) => ({ ...f, isPublic: e.target.checked }))}
            />
            Visible to all team members
          </label>
          <div className="flex items-center justify-between pt-2 border-t border-[#F0F0F0]">
            {editingEventId ? (
              <Button type="button" variant="danger" size="sm" onClick={deleteEvent}>
                Delete
              </Button>
            ) : (
              <div className="flex items-center gap-1 text-[11px] text-[#6E6E77]">
                <CalendarIcon className="h-3.5 w-3.5" /> Event
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setEventModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save Event
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Announcement Modal */}
      <Modal
        open={annModalOpen}
        onClose={() => setAnnModalOpen(false)}
        title={editingAnnId ? "Edit Announcement" : "New Announcement"}
        size="md"
      >
        <form onSubmit={saveAnnouncement} className="space-y-3">
          <Field label="Title" required>
            <Input
              required
              value={annForm.name}
              onChange={(e) => setAnnForm((f) => ({ ...f, name: e.target.value }))}
            />
          </Field>
          <Field label="Message" required>
            <Textarea
              rows={4}
              required
              value={annForm.message}
              onChange={(e) => setAnnForm((f) => ({ ...f, message: e.target.value }))}
            />
          </Field>
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
              <input
                type="checkbox"
                checked={annForm.showToStaff}
                onChange={(e) => setAnnForm((f) => ({ ...f, showToStaff: e.target.checked }))}
              />
              Show to staff
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#525252]">
              <input
                type="checkbox"
                checked={annForm.showName}
                onChange={(e) => setAnnForm((f) => ({ ...f, showName: e.target.checked }))}
              />
              Show author name
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F0F0]">
            <Button type="button" variant="secondary" onClick={() => setAnnModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
