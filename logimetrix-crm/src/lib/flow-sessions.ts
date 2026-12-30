export interface ActionDiffItem {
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

export interface ChatMessage {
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

export interface FlowSession {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

const STORAGE_KEY = "logimetrix_flow_sessions_v1";
const ACTIVE_KEY = "logimetrix_flow_active_session_v1";

export function createWelcomeMessage(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    text: "Hi! I'm **Logimetrix Flow**, your CRM assistant.\n\n- Ask live questions about leads, invoices, tasks, tickets, or projects.\n- Ask me to **create or update** leads, tasks, ticket replies, customers, notes, to-dos, or reminders — I will always show you a **preview diff** and wait for your approval first.",
    createdAt: Date.now(),
  };
}

export function createNewSession(): FlowSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "New Chat",
    updatedAt: Date.now(),
    messages: [createWelcomeMessage()],
  };
}

export function deriveSessionTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.text.trim().length > 0);
  if (!firstUser) return "New Chat";
  const clean = firstUser.text.trim().replace(/\s+/g, " ");
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}

export function loadFlowSessions(): { sessions: FlowSession[]; activeId: string } {
  if (typeof window === "undefined") {
    const s = createNewSession();
    return { sessions: [s], activeId: s.id };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: FlowSession[] = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const savedActive = window.localStorage.getItem(ACTIVE_KEY);
      const activeId = parsed.some((s) => s.id === savedActive) ? (savedActive as string) : parsed[0].id;
      return { sessions: parsed, activeId };
    }
  } catch {
    // ignore storage errors
  }
  const fresh = createNewSession();
  return { sessions: [fresh], activeId: fresh.id };
}

export function saveFlowSessions(sessions: FlowSession[], activeId: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    window.localStorage.setItem(ACTIVE_KEY, activeId);
  } catch {
    // ignore storage quota errors
  }
}
