"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/format";
import {
  ActionApprovalCard,
  MessageMarkdown,
} from "@/components/ai/FlowAssistantDrawer";
import {
  type ChatMessage,
  type FlowSession,
  type PendingActionCardData,
  createNewSession,
  deriveSessionTitle,
  loadFlowSessions,
  saveFlowSessions,
} from "@/lib/flow-sessions";

const STARTER_PROMPTS = [
  "Summarize my leads & pipeline",
  "How many overdue invoices do I have?",
  "Create a follow-up task for tomorrow",
  "Add a to-do to review open tickets",
];

export default function FlowPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<FlowSession[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const loaded = loadFlowSessions();
    setSessions(loaded.sessions);
    setActiveId(loaded.activeId);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || sessions.length === 0) return;
    saveFlowSessions(sessions, activeId);
  }, [sessions, activeId, hydrated]);

  const activeSession =
    sessions.find((s) => s.id === activeId) || sessions[0] || null;
  const messages = activeSession?.messages ?? [];

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, loading, activeId]);

  function updateActiveMessages(updater: (prev: ChatMessage[]) => ChatMessage[]) {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeId) return s;
        const nextMsgs = updater(s.messages);
        return {
          ...s,
          title: deriveSessionTitle(nextMsgs),
          updatedAt: Date.now(),
          messages: nextMsgs,
        };
      })
    );
  }

  function handleNewChat() {
    const fresh = createNewSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setTimeout(() => inputRef.current?.focus(), 60);
  }

  function handleDeleteSession(id: string) {
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) {
        const fresh = createNewSession();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) {
        setActiveId(filtered[0].id);
      }
      return filtered;
    });
  }

  async function sendPrompt(rawText: string) {
    const text = rawText.trim();
    if (!text || loading || !activeSession) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
      createdAt: Date.now(),
    };
    const historyPayload = messages
      .filter((m) => m.id !== "welcome" && !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    updateActiveMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text, history: historyPayload }),
      });
      const data = await res.json();

      if (!res.ok) {
        updateActiveMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text: data.error || "Something went wrong while contacting Logimetrix Flow.",
            createdAt: Date.now(),
            isError: true,
            retryPrompt: text,
          },
        ]);
        return;
      }

      updateActiveMessages((prev) => [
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
      updateActiveMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "Network error reaching Logimetrix Flow.",
          createdAt: Date.now(),
          isError: true,
          retryPrompt: text,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function updateActionState(updated: PendingActionCardData) {
    updateActiveMessages((prev) =>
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
      if (data.action) updateActionState(data.action);
      if (res.ok) router.refresh();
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
      if (data.action) updateActionState(data.action);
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
      // ignore
    }
  }

  const isEmptyConversation =
    messages.length === 1 && messages[0].id === "welcome";

  return (
    <div className="flex h-[calc(100vh-3.5rem)] bg-[#F7F7F8]">
      {/* Left Sidebar: Previous Chats */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E4E4E7] bg-white md:flex">
        <div className="flex items-center justify-between border-b border-[#E4E4E7] px-3.5 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#171717]" />
            <span className="text-[13px] font-semibold text-[#171717]">
              Chat History
            </span>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 rounded-md bg-[#171717] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#27272A]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.map((s) => {
            const active = s.id === activeId;
            return (
              <div
                key={s.id}
                className={cn(
                  "group flex items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] cursor-pointer transition",
                  active
                    ? "bg-[#F4F4F5] font-medium text-[#171717]"
                    : "text-[#52525B] hover:bg-[#F7F7F8]"
                )}
                onClick={() => setActiveId(s.id)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
                  <span className="truncate">{s.title}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSession(s.id);
                  }}
                  title="Delete chat"
                  className="opacity-0 group-hover:opacity-100 rounded p-1 text-[#71717A] hover:bg-[#E4E4E7] hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Chat Workspace */}
      <div className="flex flex-1 flex-col min-w-0 bg-white">
        <header className="flex items-center justify-between border-b border-[#E4E4E7] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#171717] text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[14px] font-semibold text-[#171717]">
                  Logimetrix Flow
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E4E4E7] bg-[#F7F7F8] px-2 py-0.5 text-[10.5px] font-medium text-[#52525B]">
                  <ShieldCheck className="h-3 w-3 text-[#15803D]" />
                  Approval Required
                </span>
              </div>
              <p className="text-[11px] text-[#71717A]">
                Dedicated CRM Copilot · Live metrics & approval-gated edits
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#F7F7F8] md:hidden"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
        </header>

        <div
          ref={listRef}
          className="flex-1 overflow-y-auto px-5 py-5 space-y-4 max-w-4xl w-full mx-auto"
        >
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                "flex flex-col",
                m.role === "user" ? "items-end" : "items-start"
              )}
            >
              {m.role === "user" ? (
                <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-[#171717] px-4 py-2.5 text-[13px] leading-relaxed text-white">
                  {m.text}
                </div>
              ) : (
                <div
                  className={cn(
                    "group relative w-full max-w-[92%] rounded-2xl rounded-bl-sm border px-4 py-3",
                    m.isError
                      ? "border-[#FECACA] bg-[#FEF2F2]"
                      : "border-[#E8E8EC] bg-[#FAFAFB]"
                  )}
                >
                  <MessageMarkdown text={m.text} />

                  {m.proposedAction && (
                    <ActionApprovalCard
                      action={m.proposedAction}
                      busy={busyActionId === m.proposedAction.id}
                      onConfirm={handleConfirmAction}
                      onReject={handleRejectAction}
                      onNavigate={() => {}}
                    />
                  )}

                  {m.id !== "welcome" && (
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-[#A1A1AA]">
                      <span>
                        {m.model ? m.model : "Logimetrix Flow"}
                        {typeof m.durationMs === "number" && m.durationMs > 0
                          ? ` · ${(m.durationMs / 1000).toFixed(1)}s`
                          : ""}
                      </span>
                      <div className="flex items-center gap-2">
                        {m.retryPrompt && (
                          <button
                            type="button"
                            onClick={() => sendPrompt(m.retryPrompt!)}
                            className="inline-flex items-center gap-1 font-medium text-[#171717] hover:underline"
                          >
                            <RotateCcw className="h-3 w-3" /> Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(m)}
                          className="inline-flex items-center gap-1 opacity-70 hover:opacity-100 text-[#71717A] hover:text-[#171717]"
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
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {isEmptyConversation && !loading && (
            <div className="pt-2">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[#71717A]">
                Try asking
              </div>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => sendPrompt(p)}
                    className="rounded-lg border border-[#E4E4E7] bg-white px-3 py-1.5 text-[12px] text-[#3F3F46] hover:border-[#171717] hover:bg-[#FAFAFB]"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="flex items-start">
              <div className="rounded-2xl rounded-bl-sm border border-[#E8E8EC] bg-[#FAFAFB] px-4 py-3 text-[12.5px] text-[#71717A]">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#171717]" />
                  Thinking & checking live CRM data…
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-[#E4E4E7] bg-white px-5 py-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="mx-auto flex max-w-4xl items-end gap-2"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendPrompt(input);
                }
              }}
              rows={2}
              placeholder="Ask about leads, invoices, tasks — or ask me to create/update a record…"
              className="flex-1 resize-none rounded-xl border border-[#E4E4E7] bg-[#FAFAFB] px-3.5 py-2.5 text-[13px] text-[#171717] placeholder:text-[#A1A1AA] focus:border-[#171717] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#171717] px-4 text-[12.5px] font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
