"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Maximize2,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/format";

interface ActionDiffItem {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface PendingActionCardData {
  id: string;
  actionType: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string;
  entityHref: string | null;
  summary: string;
  diffs: ActionDiffItem[];
  status: "pending" | "applied" | "rejected" | "expired" | "failed";
  errorMsg: string | null;
  expiresAt: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  proposedAction?: PendingActionCardData | null;
  isError?: boolean;
  retryPrompt?: string;
  model?: string;
  durationMs?: number;
}

const STARTER_PROMPTS = [
  "Summarize my leads & pipeline",
  "How many overdue invoices do I have?",
  "Create a follow-up task for tomorrow",
  "Add a to-do to review open tickets",
];

function createWelcomeMessage(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    text: "Hi! I'm **Flow AI**, your CRM assistant.\n\n- Ask live questions about leads, invoices, tasks, tickets, or projects.\n- Ask me to **create or update** leads, tasks, ticket replies, customers, notes, to-dos, or reminders — I will always show you a **preview diff** and wait for your approval first.",
    createdAt: Date.now(),
  };
}

// ─── Lightweight, XSS-safe Markdown Renderer ────────────────────────────────

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#171717]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#ECECEF] px-1 py-0.5 font-mono text-[11.5px] text-[#171717]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={idx} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

export function MessageMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let tableRows: string[][] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol key={`ol-${keyBase}`} className="list-decimal pl-4 space-y-1">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="list-disc pl-4 space-y-1">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  const flushTable = (keyBase: number) => {
    if (tableRows.length === 0) return;
    const [header, ...body] = tableRows;
    blocks.push(
      <div key={`tbl-${keyBase}`} className="my-1.5 overflow-x-auto rounded-lg border border-[#E4E4E7]">
        <table className="w-full border-collapse text-left text-[11.5px]">
          <thead className="bg-[#F4F4F5] text-[#52525B]">
            <tr>
              {header.map((cell, i) => (
                <th key={i} className="border-b border-[#E4E4E7] px-2.5 py-1.5 font-semibold">
                  {renderInlineMarkdown(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F1F4]">
            {body.map((row, rIdx) => (
              <tr key={rIdx} className="bg-white">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-2.5 py-1.5 text-[#171717]">
                    {renderInlineMarkdown(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      flushTable(idx);
      return;
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushList(idx);
      flushTable(idx);
      blocks.push(<hr key={`hr-${idx}`} className="my-2 border-[#E4E4E7]" />);
      return;
    }

    if (line.startsWith("|") && line.endsWith("|")) {
      flushList(idx);
      const isSeparator = /^\|[\s:|-]+\|$/.test(line);
      if (!isSeparator) {
        const cells = line.slice(1, -1).split("|").map((c) => c.trim());
        tableRows.push(cells);
      }
      return;
    }
    flushTable(idx);

    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      flushList(idx);
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? "text-[14px] font-semibold text-[#09090B] pt-1"
          : level === 2
          ? "text-[13.5px] font-semibold text-[#171717] pt-1"
          : "text-[12.5px] font-semibold text-[#3F3F46] pt-0.5";
      blocks.push(
        <div key={`h-${idx}`} className={cls}>
          {renderInlineMarkdown(headingMatch[2])}
        </div>
      );
      return;
    }

    if (line.startsWith("> ")) {
      flushList(idx);
      blocks.push(
        <blockquote
          key={`bq-${idx}`}
          className="border-l-2 border-[#D4D4D8] pl-2.5 text-[12px] text-[#52525B] italic"
        >
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      return;
    }
    if (orderedMatch) {
      if (listItems.length > 0 && !listOrdered) flushList(idx);
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
  });
  flushList(lines.length);
  flushTable(lines.length);

  return <div className="space-y-1.5 text-[13px] text-[#171717]">{blocks}</div>;
}

// ─── Approval Action Card ───────────────────────────────────────────────────

function actionBadgeMeta(actionType: string) {
  if (actionType.endsWith(".create")) {
    return { label: "CREATE", cls: "bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0]" };
  }
  if (actionType.endsWith(".reply")) {
    return { label: "REPLY", cls: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]" };
  }
  return { label: "UPDATE", cls: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]" };
}

export function ActionApprovalCard({
  action,
  busy,
  onConfirm,
  onReject,
  onNavigate,
}: {
  action: PendingActionCardData;
  busy: boolean;
  onConfirm: (id: string) => void;
  onReject: (id: string) => void;
  onNavigate: () => void;
}) {
  const badge = actionBadgeMeta(action.actionType);
  const isPending = action.status === "pending";

  return (
    <div
      className={cn(
        "mt-2.5 overflow-hidden rounded-xl border bg-white shadow-sm transition-colors",
        action.status === "applied" && "border-[#BBF7D0]",
        action.status === "rejected" && "border-[#E8E8EC] opacity-80",
        action.status === "expired" && "border-[#FDE68A]",
        action.status === "failed" && "border-[#FECACA]",
        isPending && "border-[#D4D4D8]"
      )}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[#F0F0F2] bg-[#FAFAFB] px-3 py-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide",
                badge.cls
              )}
            >
              {badge.label}
            </span>
            <span className="truncate text-[11.5px] font-medium text-[#52525B]">
              {action.entityType} · {action.entityLabel}
            </span>
          </div>
          <p className="text-[12.5px] font-semibold text-[#171717]">{action.summary}</p>
        </div>
        {action.status === "applied" && (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" />
        )}
        {action.status === "rejected" && (
          <XCircle className="h-4 w-4 shrink-0 text-[#71717A]" />
        )}
        {(action.status === "expired" || action.status === "failed") && (
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" />
        )}
      </div>

      {/* Field Diffs */}
      {action.diffs.length > 0 && (
        <div className="divide-y divide-[#F4F4F5] px-3 py-1">
          {action.diffs.map((d) => (
            <div key={d.field} className="py-2 text-[12px]">
              <div className="mb-0.5 text-[10.5px] font-medium uppercase tracking-wide text-[#71717A]">
                {d.label}
              </div>
              <div className="flex flex-wrap items-start gap-1.5 leading-snug">
                {d.before !== "—" ? (
                  <>
                    <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[#991B1B] line-through decoration-[#EF4444]/60 break-words max-w-full">
                      {d.before}
                    </span>
                    <ArrowRight className="mt-1 h-3 w-3 shrink-0 text-[#A1A1AA]" />
                  </>
                ) : null}
                <span className="rounded bg-[#F0FDF4] px-1.5 py-0.5 font-medium text-[#166534] break-words max-w-full">
                  {d.after}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer Actions / Status */}
      <div className="border-t border-[#F0F0F2] bg-[#FAFAFB] px-3 py-2">
        {isPending ? (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#52525B]" />
              Requires your approval
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => onReject(action.id)}
                className="rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#52525B] hover:bg-[#F4F4F5] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm(action.id)}
                className="inline-flex items-center gap-1 rounded-md bg-[#171717] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#27272A] disabled:opacity-50"
              >
                {busy ? (
                  "Applying..."
                ) : (
                  <>
                    <Check className="h-3 w-3" />
                    Approve & Apply
                  </>
                )}
              </button>
            </div>
          </div>
        ) : action.status === "applied" ? (
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-[#15803D]">Applied to CRM successfully</span>
            {action.entityHref && (
              <Link
                href={action.entityHref}
                onClick={onNavigate}
                className="inline-flex items-center gap-1 font-medium text-[#171717] hover:underline"
              >
                View record <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>
        ) : action.status === "rejected" ? (
          <div className="text-[11.5px] text-[#71717A]">Cancelled — no changes were made.</div>
        ) : action.status === "expired" ? (
          <div className="text-[11.5px] text-[#B45309]">
            Approval expired (10 min limit). Ask again to regenerate.
          </div>
        ) : (
          <div className="text-[11.5px] text-[#DC2626]">
            Failed to apply: {action.errorMsg || "Unknown error."}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Drawer Component ──────────────────────────────────────────────────

export function FlowAssistantDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function autoResize(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  async function submitPrompt(rawText: string) {
    const clean = rawText.trim();
    if (!clean || loading) return;

    const history = messages
      .filter((m) => m.id !== "welcome" && !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean,
      createdAt: Date.now(),
    };

    setPrompt("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: clean, history }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text: data.error || "Unable to respond right now.",
            createdAt: Date.now(),
            isError: true,
            retryPrompt: clean,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: data.answer || "No response received.",
          createdAt: Date.now(),
          proposedAction: data.proposedAction ?? null,
          model: data.model,
          durationMs: data.durationMs,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "Could not reach the AI endpoint. Check your connection or AI Settings in Setup.",
          createdAt: Date.now(),
          isError: true,
          retryPrompt: clean,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function updateActionState(updated: PendingActionCardData) {
    setMessages((prev) =>
      prev.map((m) =>
        m.proposedAction?.id === updated.id ? { ...m, proposedAction: updated } : m
      )
    );
  }

  async function handleConfirmAction(actionId: string) {
    setBusyActionId(actionId);
    try {
      const res = await fetch(`/api/ai/actions/${actionId}/confirm`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.action) {
        updateActionState(data.action);
      }
      if (res.ok) {
        router.refresh();
      } else if (!data.action) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text: `Could not apply change: ${data.error || "Request failed."}`,
            createdAt: Date.now(),
            isError: true,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "Network error while applying the approved change.",
          createdAt: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleRejectAction(actionId: string) {
    setBusyActionId(actionId);
    try {
      const res = await fetch(`/api/ai/actions/${actionId}/reject`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.action) {
        updateActionState(data.action);
      }
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCopy(msg: ChatMessage) {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1500);
    } catch {
      // Clipboard blocked
    }
  }

  function handleClear() {
    setMessages([createWelcomeMessage()]);
  }

  if (!open) return null;

  const isEmptyConversation = messages.length === 1 && messages[0].id === "welcome";

  return (
    <div className="fixed inset-0 z-50 flex justify-end sm:items-end sm:p-5">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/20 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Floating Copilot Box */}
      <aside
        role="dialog"
        aria-label="Logimetrix Flow Assistant"
        className="relative z-10 flex h-full w-full flex-col border-l border-[#E8E8EC] bg-white shadow-2xl sm:h-[min(650px,calc(100vh-5rem))] sm:max-w-[430px] sm:rounded-2xl sm:border"
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-[#E8E8EC] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#171717] text-white shrink-0">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13.5px] font-semibold text-[#171717]">Logimetrix Flow</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E4E4E7] bg-[#F7F7F8] px-2 py-0.5 text-[10px] font-medium text-[#52525B]">
                  <ShieldCheck className="h-2.5 w-2.5 text-[#15803D]" />
                  Approval Required
                </span>
              </div>
              <p className="text-[10.5px] text-[#71717A] truncate">
                Read & edit CRM · Ctrl+I to toggle
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleClear}
              title="New chat"
              aria-label="New chat"
              className="rounded-md p-1.5 text-[#71717A] hover:bg-[#F3F3F4] hover:text-[#171717]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push("/flow");
              }}
              title="Open full page"
              aria-label="Open full page"
              className="rounded-md p-1.5 text-[#71717A] hover:bg-[#F3F3F4] hover:text-[#171717]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClear}
              title="Clear conversation"
              aria-label="Clear conversation"
              className="rounded-md p-1.5 text-[#71717A] hover:bg-[#F3F3F4] hover:text-[#171717]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Close Flow AI"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#71717A] hover:bg-[#F3F3F4] hover:text-[#171717]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.map((m) => {
            const isUser = m.role === "user";
            return (
              <div
                key={m.id}
                className={cn("group flex flex-col", isUser ? "items-end" : "items-start")}
              >
                <div
                  className={cn(
                    "max-w-[92%] rounded-2xl px-3.5 py-2.5",
                    isUser
                      ? "rounded-br-sm bg-[#171717] text-[13px] text-white whitespace-pre-wrap leading-relaxed"
                      : m.isError
                        ? "rounded-bl-sm border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] w-full"
                        : "rounded-bl-sm border border-[#E8E8EC] bg-[#F7F7F8] w-full"
                  )}
                >
                  {isUser ? m.text : <MessageMarkdown text={m.text} />}

                  {m.proposedAction && (
                    <ActionApprovalCard
                      action={m.proposedAction}
                      busy={busyActionId === m.proposedAction.id}
                      onConfirm={handleConfirmAction}
                      onReject={handleRejectAction}
                      onNavigate={onClose}
                    />
                  )}
                </div>

                {/* Assistant subtle footer */}
                {!isUser && m.id !== "welcome" && (
                  <div className="mt-1 flex items-center gap-2 px-1 text-[10.5px] text-[#A1A1AA]">
                    <button
                      type="button"
                      onClick={() => handleCopy(m)}
                      className="inline-flex items-center gap-1 hover:text-[#52525B]"
                    >
                      {copiedId === m.id ? (
                        <>
                          <Check className="h-3 w-3 text-[#15803D]" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                    {m.retryPrompt && (
                      <button
                        type="button"
                        onClick={() => submitPrompt(m.retryPrompt!)}
                        className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" /> Retry
                      </button>
                    )}
                    {m.durationMs ? (
                      <span className="tabular-nums">{(m.durationMs / 1000).toFixed(1)}s</span>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}

          {/* Starter chips when conversation is fresh */}
          {isEmptyConversation && !loading && (
            <div className="pt-1">
              <p className="mb-2 text-[11px] font-medium text-[#71717A]">Try asking:</p>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => submitPrompt(suggestion)}
                    className="rounded-full border border-[#E4E4E7] bg-white px-3 py-1.5 text-[11.5px] text-[#3F3F46] transition-colors hover:border-[#171717] hover:bg-[#F7F7F8]"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Animated thinking indicator */}
          {loading && (
            <div className="flex items-start">
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E8E8EC] bg-[#F7F7F8] px-3.5 py-2.5 text-[12px] text-[#71717A]">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#71717A] [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#71717A] [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#71717A]" />
                </span>
                <span>Thinking…</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPrompt(prompt);
          }}
          className="border-t border-[#E8E8EC] bg-white p-3"
        >
          <div className="flex items-end gap-2 rounded-xl border border-[#D4D4D8] bg-[#FAFAFB] px-3 py-2 focus-within:border-[#171717] focus-within:bg-white transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                autoResize(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitPrompt(prompt);
                }
              }}
              placeholder="Ask CRM or request an edit (e.g. 'Create task to call Acme')…"
              className="max-h-32 flex-1 resize-none bg-transparent text-[13px] text-[#171717] placeholder:text-[#A1A1AA] focus:outline-none leading-relaxed"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || loading}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#171717] text-white transition-opacity hover:bg-[#27272A] disabled:opacity-35"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[10.5px] text-[#A1A1AA]">
            Enter to send · Shift+Enter for new line · Every edit requires your approval
          </p>
        </form>
      </aside>
    </div>
  );
}
