"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  Copy,
  Check,
  ShieldCheck,
  Plus,
  ExternalLink,
  Search,
  Trash2,
} from "lucide-react";
import {
  PageHeader,
  Card,
  Badge,
  Button,
  Input,
  Textarea,
  Select,
  Field,
  EmptyState,
  Tabs,
  statusTone,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { formatDate, cn } from "@/lib/format";

interface WaConfig {
  wa_phone_number_id: string;
  wa_business_account_id: string;
  wa_access_token: string;
  wa_verify_token: string;
  wa_app_secret: string;
  hasAccessToken: boolean;
  hasVerifyToken: boolean;
  hasAppSecret: boolean;
  isConfigured: boolean;
}

interface WaLog {
  id: string;
  direction: string;
  type: string;
  recipient: string | null;
  body: string;
  status: string;
  externalId: string | null;
  errorMsg: string | null;
  createdAt: string;
}

interface DigestTask {
  id: string;
  title: string;
  priority: string;
  status: string;
  dueDate: string | null;
  isOverdue: boolean;
  projectName: string | null;
}

interface DigestGroup {
  assigneeId: string | null;
  assigneeName: string;
  phone: string | null;
  overdueCount: number;
  dueTodayCount: number;
  tasks: DigestTask[];
  message: string;
}

interface MorningDigest {
  date: string;
  totalTasks: number;
  overdueTotal: number;
  dueTodayTotal: number;
  groups: DigestGroup[];
}

interface EodSummary {
  date: string;
  completedTodayCount: number;
  completedToday: { id: string; title: string; assigneeName: string }[];
  pendingCount: number;
  overdueCount: number;
  totalHoursToday: number;
  staffHours: { name: string; hours: number }[];
  message: string;
}

interface StaffItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isAdmin: boolean;
  jobTitle: string | null;
}

interface UpdateOption {
  id: string;
  number: string;
  status: string;
  customerName: string | null;
  phone: string | null;
  preview: string;
  subject?: string;
}

interface WaPayload {
  config: WaConfig;
  logs: WaLog[];
  morningDigest: MorningDigest;
  eodSummary: EodSummary;
  staff: StaffItem[];
  invoices: UpdateOption[];
  proposals: UpdateOption[];
  tickets: UpdateOption[];
}

function waStatusTone(status: string): "neutral" | "blue" | "green" | "amber" | "red" | "purple" {
  const s = status.toLowerCase();
  if (s === "sent") return "green";
  if (s === "received") return "blue";
  if (s === "unconfigured") return "amber";
  if (s === "failed") return "red";
  return statusTone(status);
}

function detectPriorityClient(text: string): "Urgent" | "High" | "Medium" | "Low" {
  const lower = text.toLowerCase();
  if (/\b(urgent|asap|immediately|critical|emergency|blocker|p0|p1)\b/.test(lower)) {
    return "Urgent";
  }
  if (
    /\b(high priority|important|today|eod|deadline|broken|issue|error|bug|escalat|down)\b/.test(
      lower
    )
  ) {
    return "High";
  }
  if (/\b(low priority|whenever|later|no rush|fyi|minor|eventually)\b/.test(lower)) {
    return "Low";
  }
  return "Medium";
}

function typeLabel(t: string): string {
  const map: Record<string, string> = {
    morning_digest: "Morning Digest",
    eod_summary: "EOD Summary",
    status_update: "Status Update",
    message_to_task: "Message → Task",
    client_update: "Client Update",
    alert: "Alert",
  };
  return map[t] ?? t;
}

export default function WhatsAppPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<WaPayload | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // EOD Recipient override
  const [eodRecipient, setEodRecipient] = useState("");

  // Message to Task state
  const [msgSender, setMsgSender] = useState("");
  const [msgTitle, setMsgTitle] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [msgAssigneeId, setMsgAssigneeId] = useState("");
  const [msgDueDate, setMsgDueDate] = useState("");
  const [lastCreatedTask, setLastCreatedTask] = useState<{
    id: string;
    title: string;
    priority: string;
  } | null>(null);

  // Client Updates state
  const [updateType, setUpdateType] = useState<"invoice" | "proposal" | "ticket">("invoice");
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const [updateRecipient, setUpdateRecipient] = useState("");
  const [updateMessage, setUpdateMessage] = useState("");

  // Logs filter state
  const [logSearch, setLogSearch] = useState("");
  const [logStatusFilter, setLogStatusFilter] = useState("all");
  const [logTypeFilter, setLogTypeFilter] = useState("all");

  // Config form state
  const [cfgPhoneId, setCfgPhoneId] = useState("");
  const [cfgBizId, setCfgBizId] = useState("");
  const [cfgAccessToken, setCfgAccessToken] = useState("");
  const [cfgVerifyToken, setCfgVerifyToken] = useState("");
  const [cfgAppSecret, setCfgAppSecret] = useState("");

  const webhookUrl = useMemo(() => {
    if (typeof window === "undefined") return "/api/whatsapp/webhook";
    return `${window.location.origin}/api/whatsapp/webhook`;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/whatsapp");
      const json = (await res.json()) as WaPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to load WhatsApp data.");
      setData(json);
      setCfgPhoneId(json.config.wa_phone_number_id);
      setCfgBizId(json.config.wa_business_account_id);
      setCfgAccessToken(json.config.wa_access_token);
      setCfgVerifyToken(json.config.wa_verify_token);
      setCfgAppSecret(json.config.wa_app_secret);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load WhatsApp integration.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Sync client update options when type or selection changes
  const updateOptions = useMemo<UpdateOption[]>(() => {
    if (!data) return [];
    if (updateType === "invoice") return data.invoices;
    if (updateType === "proposal") return data.proposals;
    return data.tickets;
  }, [data, updateType]);

  useEffect(() => {
    if (!updateOptions.length) {
      setSelectedEntityId("");
      setUpdateMessage("");
      return;
    }
    const current = updateOptions.find((o) => o.id === selectedEntityId) ?? updateOptions[0];
    if (current.id !== selectedEntityId) {
      setSelectedEntityId(current.id);
    }
    setUpdateRecipient(current.phone ?? "");
    setUpdateMessage(current.preview);
  }, [updateOptions, selectedEntityId]);

  const detectedPriority = useMemo(() => detectPriorityClient(msgBody), [msgBody]);

  const filteredLogs = useMemo(() => {
    if (!data) return [];
    const q = logSearch.trim().toLowerCase();
    return data.logs.filter((l) => {
      if (logStatusFilter !== "all" && l.status !== logStatusFilter) return false;
      if (logTypeFilter !== "all" && l.type !== logTypeFilter) return false;
      if (q) {
        const hay = `${l.recipient ?? ""} ${l.body} ${l.type} ${l.status} ${l.errorMsg ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, logSearch, logStatusFilter, logTypeFilter]);

  async function runAction(actionKey: string, payload: Record<string, unknown>) {
    setBusyAction(actionKey);
    try {
      const res = await fetch("/api/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        task?: { id: string; title: string; priority: string };
        unconfiguredCount?: number;
        log?: { status?: string };
      };
      if (!res.ok) throw new Error(json.error || "Action failed.");

      if (payload.action === "message_to_task" && json.task) {
        setLastCreatedTask(json.task);
        setMsgBody("");
        setMsgTitle("");
        setMsgSender("");
        setMsgDueDate("");
        toast.success(json.message || "CRM Task created from message.");
      } else if (
        (json.unconfiguredCount && json.unconfiguredCount > 0) ||
        json.log?.status === "unconfigured"
      ) {
        toast.info(json.message || "Logged as unconfigured. Add Meta credentials in Configuration.");
      } else {
        toast.success(json.message || "Done.");
      }
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyWebhook() {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      toast.success("Webhook URL copied.");
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      toast.error("Could not copy URL.");
    }
  }

  async function handleClearSecret(
    key: "wa_access_token" | "wa_verify_token" | "wa_app_secret"
  ) {
    await runAction(`clear_${key}`, { action: "save_config", [key]: "__CLEAR__" });
  }

  const isConfigured = Boolean(data?.config.isConfigured);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <PageHeader
        title="WhatsApp Integration"
        subtitle="Meta Business Cloud API — task digests, message-to-task capture & client updates"
        actions={
          <>
            <Badge tone={isConfigured ? "green" : "amber"}>
              {isConfigured ? "Meta Cloud API Ready" : "Not Configured (Logging Locally)"}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadData()}
              loading={loading}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </>
        }
      />

      <div className="max-w-[1380px] mx-auto px-6 py-5 space-y-4">
        {/* Honest Status Banner */}
        {!loading && !isConfigured && (
          <Card className="border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
              <div>
                <p className="text-[13px] font-medium text-[#92400E]">
                  Meta Business Cloud API credentials are not configured
                </p>
                <p className="text-xs text-[#B45309] mt-0.5">
                  Outbound sends will never be faked — they are honestly logged with status{" "}
                  <code className="font-mono bg-[#FEF3C7] px-1 rounded">unconfigured</code> in{" "}
                  WhatsApp Logs until you add your Phone Number ID and Access Token.
                </p>
              </div>
            </div>
            <Button variant="secondary" size="xs" onClick={() => setActiveTab("config")}>
              Open Configuration
            </Button>
          </Card>
        )}

        <Tabs
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { key: "overview", label: "Overview & Digests" },
            { key: "message_to_task", label: "Message to Task" },
            { key: "client_updates", label: "Client Updates" },
            { key: "logs", label: "Logs", count: data?.logs.length ?? 0 },
            { key: "config", label: "Configuration" },
          ]}
        />

        {loading && !data ? (
          <Card>
            <TableSkeleton rows={6} cols={5} />
          </Card>
        ) : (
          <>
            {/* ── Tab 1: Overview & Digests ────────────────────────────────── */}
            {activeTab === "overview" && data && (
              <div className="space-y-4">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Digest Tasks (Due / Overdue)</p>
                    <p className="text-2xl font-semibold text-[#171717] mt-1 tabular-nums">
                      {data.morningDigest.totalTasks}
                    </p>
                    <p className="text-[11px] text-[#6E6E77] mt-1">
                      {data.morningDigest.overdueTotal} overdue ·{" "}
                      {data.morningDigest.dueTodayTotal} due today
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Completed Today</p>
                    <p className="text-2xl font-semibold text-[#15803D] mt-1 tabular-nums">
                      {data.eodSummary.completedTodayCount}
                    </p>
                    <p className="text-[11px] text-[#6E6E77] mt-1">
                      {data.eodSummary.pendingCount} still open across CRM
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Hours Logged Today</p>
                    <p className="text-2xl font-semibold text-[#171717] mt-1 tabular-nums">
                      {data.eodSummary.totalHoursToday}h
                    </p>
                    <p className="text-[11px] text-[#6E6E77] mt-1">
                      {data.eodSummary.staffHours.length} active staff timer(s)
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">WhatsApp Log Entries</p>
                    <p className="text-2xl font-semibold text-[#171717] mt-1 tabular-nums">
                      {data.logs.length}
                    </p>
                    <p className="text-[11px] text-[#6E6E77] mt-1">
                      {data.logs.filter((l) => l.status === "sent").length} sent ·{" "}
                      {data.logs.filter((l) => l.status === "unconfigured").length} unconfigured
                    </p>
                  </Card>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Morning Task Digest */}
                  <Card className="flex flex-col">
                    <div className="flex items-center justify-between gap-3 border-b border-[#E8E8EC] px-4 py-3">
                      <div>
                        <h2 className="text-sm font-semibold text-[#171717]">
                          Morning Task Digest
                        </h2>
                        <p className="text-[11.5px] text-[#6E6E77]">
                          Live preview of due-today &amp; overdue tasks grouped by assignee (
                          {data.morningDigest.date})
                        </p>
                      </div>
                      <Button
                        variant="primary"
                        size="xs"
                        loading={busyAction === "morning_all"}
                        disabled={data.morningDigest.groups.length === 0}
                        onClick={() =>
                          void runAction("morning_all", { action: "send_morning_digest" })
                        }
                      >
                        <Send className="h-3 w-3" />
                        Send All
                      </Button>
                    </div>
                    <div className="p-4 space-y-3 flex-1">
                      {data.morningDigest.groups.length === 0 ? (
                        <EmptyState
                          icon={<CheckCircle2 className="h-5 w-5" />}
                          title="All caught up!"
                          description="No due-today or overdue incomplete tasks found for today."
                        />
                      ) : (
                        data.morningDigest.groups.map((g) => (
                          <div
                            key={g.assigneeId ?? "unassigned"}
                            className="rounded-lg border border-[#E8E8EC] bg-[#FAFAFB] p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="text-[13px] font-medium text-[#171717]">
                                  {g.assigneeName}
                                </p>
                                <p className="text-[11px] text-[#6E6E77]">
                                  {g.phone || "No phone number on profile"}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {g.overdueCount > 0 && (
                                  <Badge tone="red">{g.overdueCount} Overdue</Badge>
                                )}
                                {g.dueTodayCount > 0 && (
                                  <Badge tone="amber">{g.dueTodayCount} Due Today</Badge>
                                )}
                                {g.assigneeId && (
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    loading={busyAction === `morning_${g.assigneeId}`}
                                    onClick={() =>
                                      void runAction(`morning_${g.assigneeId}`, {
                                        action: "send_morning_digest",
                                        assigneeId: g.assigneeId,
                                      })
                                    }
                                  >
                                    <Send className="h-3 w-3" />
                                    Send
                                  </Button>
                                )}
                              </div>
                            </div>
                            <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#4B4B50] bg-white border border-[#E8E8EC] rounded-md p-2.5">
                              {g.message}
                            </pre>
                          </div>
                        ))
                      )}
                    </div>
                  </Card>

                  {/* EOD Manager Summary */}
                  <Card className="flex flex-col">
                    <div className="flex items-center justify-between gap-3 border-b border-[#E8E8EC] px-4 py-3">
                      <div>
                        <h2 className="text-sm font-semibold text-[#171717]">
                          EOD Manager Summary
                        </h2>
                        <p className="text-[11.5px] text-[#6E6E77]">
                          Completed vs pending tasks &amp; today&apos;s logged hours (
                          {data.eodSummary.date})
                        </p>
                      </div>
                      <Button
                        variant="primary"
                        size="xs"
                        loading={busyAction === "eod"}
                        onClick={() =>
                          void runAction("eod", {
                            action: "send_eod_summary",
                            recipient: eodRecipient,
                          })
                        }
                      >
                        <Send className="h-3 w-3" />
                        Send Summary
                      </Button>
                    </div>
                    <div className="p-4 space-y-3 flex-1">
                      <Field label="Recipient Phone (optional, defaults to first Admin phone)">
                        <Input
                          value={eodRecipient}
                          onChange={(e) => setEodRecipient(e.target.value)}
                          placeholder="+91 9876543210"
                        />
                      </Field>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-md border border-[#E8E8EC] bg-[#FAFAFB] p-2.5">
                          <p className="text-[11px] text-[#6E6E77]">Completed</p>
                          <p className="text-base font-semibold text-[#15803D] tabular-nums">
                            {data.eodSummary.completedTodayCount}
                          </p>
                        </div>
                        <div className="rounded-md border border-[#E8E8EC] bg-[#FAFAFB] p-2.5">
                          <p className="text-[11px] text-[#6E6E77]">Pending</p>
                          <p className="text-base font-semibold text-[#171717] tabular-nums">
                            {data.eodSummary.pendingCount}
                          </p>
                        </div>
                        <div className="rounded-md border border-[#E8E8EC] bg-[#FAFAFB] p-2.5">
                          <p className="text-[11px] text-[#6E6E77]">Hours Logged</p>
                          <p className="text-base font-semibold text-[#171717] tabular-nums">
                            {data.eodSummary.totalHoursToday}h
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-[#4B4B50] mb-1">Message Preview</p>
                        <pre className="whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-[#4B4B50] bg-[#FAFAFB] border border-[#E8E8EC] rounded-md p-3">
                          {data.eodSummary.message}
                        </pre>
                      </div>
                    </div>
                  </Card>
                </div>
              </div>
            )}

            {/* ── Tab 2: Message to Task ───────────────────────────────────── */}
            {activeTab === "message_to_task" && data && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Card className="lg:col-span-2 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#171717] flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4 text-[#4B4B50]" />
                        Convert WhatsApp Message to CRM Task
                      </h2>
                      <p className="text-xs text-[#6E6E77] mt-0.5">
                        Paste a client WhatsApp message or voice-note transcript. Priority keywords
                        (urgent, asap, issue, low priority) are detected automatically.
                      </p>
                    </div>
                    {msgBody.trim() && (
                      <Badge tone={statusTone(detectedPriority)}>
                        Detected Priority: {detectedPriority}
                      </Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Client / Sender (Name or Phone)">
                      <Input
                        value={msgSender}
                        onChange={(e) => setMsgSender(e.target.value)}
                        placeholder="e.g. Rajesh Sharma (+91 9820012345)"
                      />
                    </Field>
                    <Field label="Task Title (optional, auto-extracted)">
                      <Input
                        value={msgTitle}
                        onChange={(e) => setMsgTitle(e.target.value)}
                        placeholder="Leave blank to extract from first line"
                      />
                    </Field>
                  </div>

                  <Field label="WhatsApp Message / Voice-Note Transcript" required>
                    <Textarea
                      rows={6}
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      placeholder="Paste client message here, e.g. 'URGENT: Please send the revised GST invoice for March before 5pm today so finance can clear payment.'"
                    />
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Assign To">
                      <Select
                        value={msgAssigneeId}
                        onChange={(e) => setMsgAssigneeId(e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {data.staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.jobTitle ? ` — ${s.jobTitle}` : ""}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Due Date">
                      <Input
                        type="date"
                        value={msgDueDate}
                        onChange={(e) => setMsgDueDate(e.target.value)}
                      />
                    </Field>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setMsgBody("");
                        setMsgTitle("");
                        setMsgSender("");
                        setMsgDueDate("");
                      }}
                    >
                      Clear
                    </Button>
                    <Button
                      variant="primary"
                      loading={busyAction === "msg_to_task"}
                      disabled={!msgBody.trim()}
                      onClick={() =>
                        void runAction("msg_to_task", {
                          action: "message_to_task",
                          sender: msgSender,
                          title: msgTitle,
                          message: msgBody,
                          assignedToId: msgAssigneeId || null,
                          dueDate: msgDueDate || null,
                        })
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create CRM Task
                    </Button>
                  </div>
                </Card>

                <div className="space-y-4">
                  <Card className="p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6E77]">
                      Keyword Priority Rules
                    </h3>
                    <div className="space-y-2 text-xs text-[#4B4B50]">
                      <div className="flex items-start gap-2">
                        <Badge tone="red">Urgent</Badge>
                        <span>urgent, asap, immediately, critical, blocker, p0, p1</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Badge tone="amber">High</Badge>
                        <span>important, today, eod, deadline, broken, issue, error, bug</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Badge tone="neutral">Low</Badge>
                        <span>low priority, whenever, later, no rush, fyi, minor</span>
                      </div>
                    </div>
                  </Card>

                  {lastCreatedTask && (
                    <Card className="p-4 border-[#BBF7D0] bg-[#F0FDF4] space-y-2">
                      <div className="flex items-center gap-2 text-[#15803D]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span className="text-xs font-semibold">Task Created in CRM</span>
                      </div>
                      <p className="text-[13px] font-medium text-[#171717]">
                        {lastCreatedTask.title}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <Badge tone={statusTone(lastCreatedTask.priority)}>
                          {lastCreatedTask.priority}
                        </Badge>
                        <Link
                          href="/tasks"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline"
                        >
                          View in Tasks
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    </Card>
                  )}
                </div>
              </div>
            )}

            {/* ── Tab 3: Client Updates ────────────────────────────────────── */}
            {activeTab === "client_updates" && data && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Card className="lg:col-span-2 p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#171717]">
                      Send Client Status Update
                    </h2>
                    <p className="text-xs text-[#6E6E77] mt-0.5">
                      Pick an invoice, proposal, or support ticket to generate a formatted WhatsApp
                      update message.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Record Type">
                      <Select
                        value={updateType}
                        onChange={(e) => {
                          setUpdateType(e.target.value as "invoice" | "proposal" | "ticket");
                          setSelectedEntityId("");
                        }}
                      >
                        <option value="invoice">Invoice ({data.invoices.length})</option>
                        <option value="proposal">Proposal ({data.proposals.length})</option>
                        <option value="ticket">Support Ticket ({data.tickets.length})</option>
                      </Select>
                    </Field>
                    <Field label={`Select ${updateType}`}>
                      <Select
                        value={selectedEntityId}
                        onChange={(e) => setSelectedEntityId(e.target.value)}
                      >
                        {updateOptions.length === 0 && <option value="">No records found</option>}
                        {updateOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.number}
                            {o.customerName ? ` — ${o.customerName}` : ""} ({o.status})
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>

                  <Field label="Recipient WhatsApp Phone">
                    <Input
                      value={updateRecipient}
                      onChange={(e) => setUpdateRecipient(e.target.value)}
                      placeholder="+91 9876543210"
                    />
                  </Field>

                  <Field label="Message Preview (editable)">
                    <Textarea
                      rows={8}
                      value={updateMessage}
                      onChange={(e) => setUpdateMessage(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </Field>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E8E8EC]">
                    <p className="text-[11.5px] text-[#6E6E77]">
                      {isConfigured
                        ? "Will send immediately via Meta Business Cloud API."
                        : "Will log as unconfigured in WhatsApp Logs until API credentials are saved."}
                    </p>
                    <Button
                      variant="primary"
                      loading={busyAction === "client_update"}
                      disabled={!selectedEntityId || !updateMessage.trim()}
                      onClick={() =>
                        void runAction("client_update", {
                          action: "client_update",
                          entityType: updateType,
                          entityId: selectedEntityId,
                          recipient: updateRecipient,
                          customMessage: updateMessage,
                        })
                      }
                    >
                      <Send className="h-3.5 w-3.5" />
                      {isConfigured ? "Send via WhatsApp" : "Queue / Log Update"}
                    </Button>
                  </div>
                </Card>

                <Card className="p-4 space-y-3 h-fit">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6E77]">
                    Delivery Policy
                  </h3>
                  <ul className="space-y-2 text-xs text-[#4B4B50] list-disc pl-4">
                    <li>Every outbound attempt is permanently recorded in the Logs tab.</li>
                    <li>Phone numbers are normalized to digits before calling Graph API v20.0.</li>
                    <li>
                      When credentials are missing, messages are recorded honestly as{" "}
                      <code className="font-mono text-[11px] bg-[#F3F3F4] px-1 rounded">
                        unconfigured
                      </code>{" "}
                      — never faked as sent.
                    </li>
                  </ul>
                </Card>
              </div>
            )}

            {/* ── Tab 4: Logs ──────────────────────────────────────────────── */}
            {activeTab === "logs" && data && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8EC] px-4 py-3">
                  <div className="relative w-full sm:w-64">
                    <Search className="h-3.5 w-3.5 text-[#9B9BA3] absolute left-2.5 top-2.5" />
                    <Input
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Search recipient, message..."
                      className="pl-8"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={logStatusFilter}
                      onChange={(e) => setLogStatusFilter(e.target.value)}
                      className="w-36"
                    >
                      <option value="all">All Statuses</option>
                      <option value="sent">Sent</option>
                      <option value="received">Received</option>
                      <option value="unconfigured">Unconfigured</option>
                      <option value="failed">Failed</option>
                    </Select>
                    <Select
                      value={logTypeFilter}
                      onChange={(e) => setLogTypeFilter(e.target.value)}
                      className="w-40"
                    >
                      <option value="all">All Types</option>
                      <option value="morning_digest">Morning Digest</option>
                      <option value="eod_summary">EOD Summary</option>
                      <option value="message_to_task">Message → Task</option>
                      <option value="client_update">Client Update</option>
                      <option value="status_update">Status Update</option>
                      <option value="alert">Alert</option>
                    </Select>
                  </div>
                </div>

                {filteredLogs.length === 0 ? (
                  <EmptyState
                    icon={<MessageSquare className="h-5 w-5" />}
                    title="No WhatsApp logs yet"
                    description="Digests, client updates, message-to-task imports, and webhook events will appear here."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="bg-[#FAFAFB] text-[11px] font-medium text-[#6E6E77] uppercase tracking-wide border-b border-[#E8E8EC]">
                        <tr>
                          <th className="px-4 py-2.5">Timestamp</th>
                          <th className="px-4 py-2.5">Direction</th>
                          <th className="px-4 py-2.5">Type</th>
                          <th className="px-4 py-2.5">Recipient / Sender</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Message / Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F1F3]">
                        {filteredLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-[#FAFAFB] align-top">
                            <td className="px-4 py-3 whitespace-nowrap text-[#6E6E77] tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatDate(log.createdAt, true)}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap capitalize text-[#4B4B50]">
                              {log.direction}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-[#171717] font-medium">
                              {typeLabel(log.type)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-[#4B4B50]">
                              {log.recipient || "—"}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge tone={waStatusTone(log.status)}>{log.status}</Badge>
                            </td>
                            <td className="px-4 py-3 max-w-md">
                              <p className="text-[#171717] whitespace-pre-wrap line-clamp-3 text-xs">
                                {log.body}
                              </p>
                              {log.errorMsg && (
                                <p className="text-[11px] text-[#B45309] mt-1">{log.errorMsg}</p>
                              )}
                              {log.externalId && (
                                <p className="text-[11px] text-[#6E6E77] font-mono mt-1">
                                  ID: {log.externalId}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            {/* ── Tab 5: Configuration ─────────────────────────────────────── */}
            {activeTab === "config" && data && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Card className="lg:col-span-2 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#171717] flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 text-[#4B4B50]" />
                        Meta Business Cloud API Credentials
                      </h2>
                      <p className="text-xs text-[#6E6E77] mt-0.5">
                        Admin-only settings stored in the CRM database. Secret tokens are masked
                        with <code className="font-mono">••••</code> and never overwritten unless
                        replaced or explicitly cleared.
                      </p>
                    </div>
                    <Badge tone={isConfigured ? "green" : "amber"}>
                      {isConfigured ? "Configured" : "Unconfigured"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Phone Number ID">
                      <Input
                        value={cfgPhoneId}
                        onChange={(e) => setCfgPhoneId(e.target.value)}
                        placeholder="e.g. 109876543210987"
                      />
                    </Field>
                    <Field label="WhatsApp Business Account ID">
                      <Input
                        value={cfgBizId}
                        onChange={(e) => setCfgBizId(e.target.value)}
                        placeholder="e.g. 102938475610293"
                      />
                    </Field>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-end gap-2">
                      <Field label="Access Token (Permanent System User Token)" className="flex-1">
                        <Input
                          type="password"
                          value={cfgAccessToken}
                          onChange={(e) => setCfgAccessToken(e.target.value)}
                          placeholder="Paste Meta Graph API Bearer token"
                        />
                      </Field>
                      {data.config.hasAccessToken && (
                        <Button
                          variant="danger"
                          size="sm"
                          loading={busyAction === "clear_wa_access_token"}
                          onClick={() => void handleClearSecret("wa_access_token")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </Button>
                      )}
                    </div>

                    <div className="flex items-end gap-2">
                      <Field label="Webhook Verify Token" className="flex-1">
                        <Input
                          type="password"
                          value={cfgVerifyToken}
                          onChange={(e) => setCfgVerifyToken(e.target.value)}
                          placeholder="Custom string for Meta webhook GET verification"
                        />
                      </Field>
                      {data.config.hasVerifyToken && (
                        <Button
                          variant="danger"
                          size="sm"
                          loading={busyAction === "clear_wa_verify_token"}
                          onClick={() => void handleClearSecret("wa_verify_token")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </Button>
                      )}
                    </div>

                    <div className="flex items-end gap-2">
                      <Field
                        label="App Secret (for HMAC-SHA256 webhook signature validation)"
                        className="flex-1"
                      >
                        <Input
                          type="password"
                          value={cfgAppSecret}
                          onChange={(e) => setCfgAppSecret(e.target.value)}
                          placeholder="Meta App Secret"
                        />
                      </Field>
                      {data.config.hasAppSecret && (
                        <Button
                          variant="danger"
                          size="sm"
                          loading={busyAction === "clear_wa_app_secret"}
                          onClick={() => void handleClearSecret("wa_app_secret")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-[#E8E8EC]">
                    <Button
                      variant="primary"
                      loading={busyAction === "save_config"}
                      onClick={() =>
                        void runAction("save_config", {
                          action: "save_config",
                          wa_phone_number_id: cfgPhoneId,
                          wa_business_account_id: cfgBizId,
                          wa_access_token: cfgAccessToken,
                          wa_verify_token: cfgVerifyToken,
                          wa_app_secret: cfgAppSecret,
                        })
                      }
                    >
                      Save Configuration
                    </Button>
                  </div>
                </Card>

                <Card className="p-4 space-y-3 h-fit">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6E77]">
                    Webhook Callback URL
                  </h3>
                  <p className="text-xs text-[#4B4B50]">
                    Configure this URL in your Meta App Dashboard under{" "}
                    <strong>WhatsApp → Configuration → Webhook</strong>.
                  </p>
                  <div className="flex items-center gap-2">
                    <Input value={webhookUrl} readOnly className="font-mono text-[11.5px]" />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleCopyWebhook()}
                    >
                      {copiedWebhook ? (
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                  <div className={cn("rounded-md border border-[#E8E8EC] bg-[#FAFAFB] p-3 text-[11.5px] text-[#4B4B50] space-y-1")}>
                    <p className="font-medium text-[#171717]">Incoming Quick-Replies Parsed</p>
                    <p>
                      • <code className="font-mono">done</code> /{" "}
                      <code className="font-mono">complete</code> → Complete hint
                    </p>
                    <p>
                      • <code className="font-mono">in progress</code> → In Progress hint
                    </p>
                    <p>
                      • <code className="font-mono">help</code> → Alert / Awaiting Feedback hint
                    </p>
                  </div>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
