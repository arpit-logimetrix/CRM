"use client";

import React, { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Home,
  LayoutGrid,
  Users,
  Building2,
  Receipt,
  Repeat,
  Wallet,
  FileSignature,
  FolderKanban,
  CheckSquare,
  LifeBuoy,
  BookOpen,
  Newspaper,
  Wrench,
  BarChart3,
  Settings,
  MapPin,
  MessageCircle,
  Search,
  Bell,
  Sparkles,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  LogOut,
  CheckCircle2,
  Filter,
  Square,
  Play,
  Globe,
  X,
  Send,
  Trash2,
  Menu,
} from "lucide-react";
import { cn, formatDuration, SUPPORTED_LANGUAGES } from "@/lib/format";
import { Modal, Input, Button, Select } from "@/components/ui";
import { FlowAssistantDrawer } from "@/components/ai/FlowAssistantDrawer";
import { useToast } from "@/components/ui/Toast";
import { BrandMark } from "@/components/ui/BrandMark";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  roleName: string | null;
  language: string;
  jobTitle: string | null;
}

interface NavChild {
  href: string;
  label: string;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavChild[];
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Core",
    items: [
      { href: "/", label: "Home", icon: Home },
      { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
      { href: "/flow", label: "Logimetrix Flow", icon: Sparkles },
      { href: "/leads", label: "Leads", icon: Users },
      { href: "/customers", label: "Customers", icon: Building2 },
    ],
  },
  {
    title: "Sales & Finance",
    items: [
      {
        href: "/sales",
        label: "Sales & Billing",
        icon: Receipt,
        children: [
          { href: "/sales?tab=proposals", label: "Proposals" },
          { href: "/sales?tab=estimates", label: "Estimates" },
          { href: "/sales?tab=invoices", label: "Invoices" },
          { href: "/sales?tab=payments", label: "Payments" },
          { href: "/sales?tab=credit_notes", label: "Credit Notes" },
          { href: "/sales?tab=items", label: "Items Catalog" },
        ],
      },
      { href: "/subscriptions", label: "Subscriptions", icon: Repeat },
      { href: "/expenses", label: "Expenses", icon: Wallet },
      { href: "/contracts", label: "Contracts", icon: FileSignature },
    ],
  },
  {
    title: "Work",
    items: [
      { href: "/projects", label: "Projects", icon: FolderKanban },
      {
        href: "/tasks",
        label: "Tasks",
        icon: CheckSquare,
        children: [
          { href: "/tasks?tab=list", label: "All Tasks" },
          { href: "/tasks?tab=timesheets", label: "Timesheets" },
        ],
      },
      { href: "/todos", label: "To-Do", icon: CheckCircle2 },
      { href: "/field-sales", label: "Field Sales", icon: MapPin },
    ],
  },
  {
    title: "Support",
    items: [
      {
        href: "/tickets",
        label: "Tickets",
        icon: LifeBuoy,
        children: [
          { href: "/tickets?tab=tickets", label: "Support Queue" },
          { href: "/tickets?tab=config", label: "Helpdesk Config" },
        ],
      },
      { href: "/whatsapp", label: "WhatsApp", icon: MessageCircle },
      { href: "/knowledge-base", label: "Knowledge Base", icon: BookOpen },
      { href: "/newsfeed", label: "Newsfeed", icon: Newspaper },
    ],
  },
  {
    title: "System",
    items: [
      {
        href: "/utilities",
        label: "Utilities",
        icon: Wrench,
        children: [
          { href: "/utilities?tab=calendar", label: "Calendar" },
          { href: "/utilities?tab=announcements", label: "Announcements" },
          { href: "/utilities?tab=media", label: "Media Library" },
          { href: "/utilities?tab=bulk", label: "Bulk Export" },
          { href: "/utilities?tab=activity", label: "Activity Log" },
        ],
      },
      {
        href: "/reports",
        label: "Reports",
        icon: BarChart3,
        children: [
          { href: "/reports?type=sales", label: "Sales" },
          { href: "/reports?type=expenses", label: "Expenses" },
          { href: "/reports?type=expenses_vs_income", label: "Expenses vs Income" },
          { href: "/reports?type=leads", label: "Leads" },
          { href: "/reports?type=timesheets", label: "Timesheets" },
          { href: "/reports?type=kb", label: "KB Articles" },
        ],
      },
      {
        href: "/setup",
        label: "Setup",
        icon: Settings,
        children: [
          { href: "/setup?tab=general", label: "General" },
          { href: "/setup?tab=staff", label: "Staff & Roles" },
          { href: "/setup?tab=finance", label: "Finance" },
          { href: "/setup?tab=custom_fields", label: "Custom Fields" },
          { href: "/setup?tab=email_templates", label: "Email Templates" },
          { href: "/setup?tab=gdpr", label: "GDPR" },
          { href: "/setup?tab=ai", label: "AI Settings" },
          { href: "/setup?tab=security", label: "Security" },
        ],
      },
    ],
  },
];

function SidebarSubLink({
  href,
  label,
  onNavigate,
}: {
  href: string;
  label: string;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [targetPath, targetQuery] = href.split("?");
  let isActive = false;
  if (pathname === targetPath && targetQuery) {
    const qp = new URLSearchParams(targetQuery);
    isActive = Array.from(qp.entries()).every(([k, v]) => searchParams.get(k) === v);
  }
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn(
        "flex items-center rounded-md px-2 h-[26px] text-[12px] transition-colors truncate",
        isActive
          ? "bg-white text-[#171717] font-medium shadow-[0_1px_1px_rgba(0,0,0,0.04)] border border-[#E4E4E7]"
          : "text-[#52525B] hover:bg-[#ECECEE] hover:text-[#171717] border border-transparent"
      )}
    >
      <span className="truncate">{label}</span>
    </Link>
  );
}

const QUICK_CREATE = [
  { label: "Lead", href: "/leads?new=1" },
  { label: "Customer", href: "/customers?new=1" },
  { label: "Invoice", href: "/sales?tab=invoices&new=1" },
  { label: "Estimate", href: "/sales?tab=estimates&new=1" },
  { label: "Proposal", href: "/sales?tab=proposals&new=1" },
  { label: "Credit Note", href: "/sales?tab=credit_notes&new=1" },
  { label: "Subscription", href: "/subscriptions?new=1" },
  { label: "Expense", href: "/expenses?new=1" },
  { label: "Contract", href: "/contracts?new=1" },
  { label: "Project", href: "/projects?new=1" },
  { label: "Task", href: "/tasks?new=1" },
  { label: "Ticket", href: "/tickets?new=1" },
  { label: "KB Article", href: "/knowledge-base?new=1" },
  { label: "Event", href: "/utilities?tab=calendar&new=1" },
  { label: "Staff Member", href: "/setup?tab=staff" },
];

interface TodoEntry {
  id: string;
  description: string;
  finished: boolean;
}

export default function AppShell({
  user,
  children,
}: {
  user: ShellUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Sub-menus start collapsed and open ONLY when the user clicks them
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<{ type: string; title: string; subtitle: string; href: string }[]>([]);
  const [searchIdx, setSearchIdx] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<{ id: string; title: string; message: string; link: string | null; isRead: boolean }[]>([]);
  const [unread, setUnread] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [activeTimers, setActiveTimers] = useState<{ id: string; startTime: string; task: { id: string; title: string } }[]>([]);
  const [timerTasks, setTimerTasks] = useState<{ id: string; title: string }[]>([]);
  const [timerTaskId, setTimerTaskId] = useState("");
  const [nowTick, setNowTick] = useState(Date.now());

  // To-Do Modal & live counter
  const [todoOpen, setTodoOpen] = useState(false);
  const [todos, setTodos] = useState<TodoEntry[]>([]);
  const [pendingTodos, setPendingTodos] = useState(0);
  const [newTodoText, setNewTodoText] = useState("");
  const [todoBusy, setTodoBusy] = useState(false);

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [lang, setLang] = useState(user.language || "en");

  // Flow AI Drawer (CTRL+I)
  const [flowOpen, setFlowOpen] = useState(false);

  const toggleGroup = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Keyboard shortcuts CTRL+K and CTRL+I
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
        e.preventDefault();
        setFlowOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setFlowOpen(false);
        setUserMenuOpen(false);
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const [nRes, tRes, tmRes] = await Promise.all([
        fetch("/api/notifications"),
        fetch("/api/todos"),
        fetch("/api/timers"),
      ]);
      if (nRes.ok) {
        const nd = await nRes.json();
        setNotifs(nd.items || []);
        setUnread(nd.unread || 0);
      }
      if (tRes.ok) {
        const td = await tRes.json();
        setTodos(td.items || []);
        setPendingTodos(td.pending || 0);
      }
      if (tmRes.ok) {
        const tmd = await tmRes.json();
        setActiveTimers(tmd.active || []);
        setTimerTasks(tmd.tasks || []);
        setTimerTaskId((cur) => cur || tmd.tasks?.[0]?.id || "");
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    loadMeta();
    const id = setInterval(loadMeta, 30000);
    const onTodoSync = () => loadMeta();
    window.addEventListener("lmx:todos-changed", onTodoSync);
    return () => {
      clearInterval(id);
      window.removeEventListener("lmx:todos-changed", onTodoSync);
    };
  }, [loadMeta]);

  useEffect(() => {
    if (activeTimers.length === 0) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeTimers.length]);

  useEffect(() => {
    if (!searchOpen) return;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(searchQ)}`);
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.results || []);
        if (data.recent) setRecentSearches(data.recent);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [searchQ, searchOpen]);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    loadMeta();
  }

  async function addTodo(e: React.FormEvent) {
    e.preventDefault();
    const description = newTodoText.trim();
    if (!description) {
      toast.error("Please enter a to-do description");
      return;
    }
    setTodoBusy(true);
    try {
      const res = await fetch("/api/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to add to-do");
        return;
      }
      setNewTodoText("");
      if (data.item) {
        setTodos((prev) => [data.item, ...prev.filter((t) => t.id !== data.item.id)]);
        setPendingTodos((c) => c + 1);
      } else {
        await loadMeta();
      }
      toast.success("To-Do added");
      window.dispatchEvent(new Event("lmx:todos-changed"));
    } catch {
      toast.error("Network error while adding to-do");
    } finally {
      setTodoBusy(false);
    }
  }

  async function toggleTodo(id: string, finished: boolean) {
    await fetch("/api/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, finished: !finished }),
    });
    await loadMeta();
  }

  async function deleteTodo(id: string) {
    await fetch(`/api/todos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadMeta();
  }

  async function startTimer() {
    if (!timerTaskId) return;
    await fetch("/api/timers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: timerTaskId }),
    });
    loadMeta();
  }

  async function stopTimer(id: string) {
    await fetch("/api/timers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    loadMeta();
  }

  async function handleLangChange(code: string) {
    setLang(code);
    await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: code }),
    }).catch(() => {});
  }

  async function handleLogout() {
    if (activeTimers.length > 0) {
      const ok = window.confirm(
        `You have ${activeTimers.length} running task timer(s). Sign out anyway?`
      );
      if (!ok) return;
    }
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F7F7F8]">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/25 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar — Frappe CRM clean light aesthetic */}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E8E8EC] bg-[#F7F7F8] transition-all duration-150 shrink-0 lg:static",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          collapsed ? "w-[56px]" : "w-[232px]"
        )}
      >
        <button
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden lg:flex absolute -right-2.5 top-1/2 z-20 h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-[#E8E8EC] bg-white text-[#6E6E77] shadow-sm hover:text-[#171717]"
        >
          {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
        </button>

        {/* Brand row */}
        <div className="flex items-center justify-between px-3 h-[48px] shrink-0 border-b border-[#EAEAEF]">
          <Link href="/" onClick={() => setMobileOpen(false)} className="min-w-0">
            {collapsed ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-[#EC4899] to-[#DB2777] text-white">
                <Filter className="h-3.5 w-3.5" />
              </span>
            ) : (
              <BrandMark label="CRM" size="sm" />
            )}
          </Link>
          {!collapsed && (
            <button
              onClick={() => setQuickOpen(true)}
              title="Quick Create"
              aria-label="Quick Create"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E4E4E7] bg-white text-[#4B4B50] hover:bg-[#F1F1F3] hover:text-[#171717]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Navigation links grouped by section; clicking expandable rows only toggles */}
        <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-3">
          {NAV_SECTIONS.map((section, sIdx) => (
            <div
              key={section.title}
              className={cn(sIdx > 0 && "pt-2.5 border-t border-[#EAEAEF]")}
            >
              {!collapsed && (
                <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-[0.04em] text-[#8E8E98]">
                  {section.title}
                </p>
              )}
              <div className="space-y-[2px]">
                {section.items.map(({ href, label, icon: Icon, children: subItems }) => {
                  const active =
                    href === "/"
                      ? pathname === "/"
                      : pathname === href || pathname.startsWith(href + "/");
                  const hasChildren = Boolean(subItems && subItems.length > 0);
                  const isOpen = Boolean(expanded[href]);

                  // Expandable module: clicking anywhere on the row ONLY expands/collapses
                  if (hasChildren && !collapsed) {
                    return (
                      <div key={href}>
                        <button
                          type="button"
                          onClick={() => toggleGroup(href)}
                          aria-expanded={isOpen}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-md px-2 h-[30px] text-[12.5px] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15",
                            active && !isOpen
                              ? "bg-white text-[#171717] font-medium border border-[#E4E4E7] shadow-[0_1px_1px_rgba(0,0,0,0.03)]"
                              : active
                              ? "text-[#171717] font-medium hover:bg-[#ECECEE] border border-transparent"
                              : "text-[#4B4B50] hover:bg-[#ECECEE] hover:text-[#171717] border border-transparent"
                          )}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon
                              className={cn(
                                "h-[15px] w-[15px] shrink-0",
                                active ? "text-[#171717]" : "text-[#6E6E77]"
                              )}
                            />
                            <span className="truncate">{label}</span>
                          </span>
                          <ChevronRight
                            className={cn(
                              "h-3.5 w-3.5 shrink-0 text-[#8E8E98] transition-transform duration-150",
                              isOpen && "rotate-90 text-[#4B4B50]"
                            )}
                          />
                        </button>

                        {isOpen && (
                          <div className="ml-[16px] mt-1 mb-1.5 border-l border-[#E0E0E6] pl-2.5 space-y-[2px]">
                            <Suspense fallback={null}>
                              {subItems!.map((child) => (
                                <SidebarSubLink
                                  key={child.href}
                                  href={child.href}
                                  label={child.label}
                                  onNavigate={() => setMobileOpen(false)}
                                />
                              ))}
                            </Suspense>
                          </div>
                        )}
                      </div>
                    );
                  }

                  // Direct link (or collapsed sidebar icon-only mode)
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? label : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 h-[30px] text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15",
                        collapsed && "justify-center px-0",
                        active
                          ? "bg-white text-[#171717] font-medium border border-[#E4E4E7] shadow-[0_1px_1px_rgba(0,0,0,0.03)]"
                          : "text-[#4B4B50] hover:bg-[#ECECEE] hover:text-[#171717] border border-transparent"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-[15px] w-[15px] shrink-0",
                          active ? "text-[#171717]" : "text-[#6E6E77]"
                        )}
                      />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Compact utility row: Timer & Working To-Do Modal trigger */}
        {!collapsed && (
          <div className="flex items-center gap-1 px-2 py-2 border-t border-[#EAEAEF]">
            <button
              onClick={() => setTimerOpen(true)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11.5px] font-medium border transition-colors",
                activeTimers.length > 0
                  ? "bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]"
                  : "bg-white border-[#E4E4E7] text-[#4B4B50] hover:bg-[#F1F1F3]"
              )}
            >
              <Clock className="h-3 w-3" />
              {activeTimers.length > 0 ? `${activeTimers.length} Running` : "Timer"}
            </button>
            <button
              onClick={() => setTodoOpen(true)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-2 py-1.5 text-[11.5px] font-medium text-[#4B4B50] hover:bg-[#F1F1F3]"
            >
              <CheckCircle2 className="h-3 w-3" />
              To-Do ({pendingTodos})
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-[#F7F7F8]">
        {/* Top Utility Bar — Search, Flow, Notifications & Profile right-aligned */}
        <header className="no-print relative z-20 flex h-[48px] shrink-0 items-center justify-between gap-3 border-b border-[#E8E8EC] bg-white px-3 sm:px-5">
          {/* Left: mobile menu toggle */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-[#4B4B50] hover:bg-[#F3F3F4] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="lg:hidden">
              <BrandMark label="CRM" size="sm" />
            </span>
          </div>

          {/* Right: Search, Flow, Notifications, Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search CRM"
              className="flex h-8 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-[#F7F7F8] px-2.5 sm:px-3 text-[12.5px] text-[#6E6E77] hover:bg-[#EFEFF1] hover:text-[#171717] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden md:inline rounded bg-white border border-[#E4E4E7] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6E77] leading-none">
                CTRL+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setFlowOpen(true)}
              aria-label="Open Flow AI"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-[12.5px] font-medium text-[#4B4B50] hover:bg-[#F3F3F4] hover:text-[#171717] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6E6E77]" />
              <span className="hidden sm:inline">Flow</span>
              <kbd className="hidden xl:inline rounded bg-[#F3F3F4] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6E77] leading-none">
                CTRL+I
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Notifications"
              className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#4B4B50] hover:bg-[#F3F3F4] hover:text-[#171717] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15"
            >
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#171717] px-1 text-[10px] font-semibold text-white tabular-nums leading-none">
                  {unread}
                </span>
              )}
            </button>

            <span className="hidden sm:block h-5 w-px bg-[#E8E8EC] mx-0.5" />

            {/* User Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-label="User menu"
                aria-expanded={userMenuOpen}
                className="flex h-8 items-center gap-2 rounded-lg border border-transparent px-1.5 hover:bg-[#F3F3F4] hover:border-[#E8E8EC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#171717] text-[10px] font-semibold text-white">
                  {initials}
                </span>
                <span className="hidden sm:inline max-w-[130px] truncate text-[12.5px] font-medium text-[#171717]">
                  {user.name}
                </span>
                <ChevronDown className="hidden sm:inline h-3.5 w-3.5 text-[#6E6E77]" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-[#E8E8EC] bg-white p-2 shadow-lg space-y-2">
                  <div className="px-2 py-1.5 border-b border-[#F3F3F4]">
                    <p className="text-[12.5px] font-medium text-[#171717] truncate">{user.name}</p>
                    <p className="text-[11px] text-[#6E6E77] truncate">{user.email}</p>
                  </div>
                  <div className="px-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E77] mb-1">
                      <Globe className="h-3 w-3" /> Language
                    </div>
                    <Select
                      value={lang}
                      onChange={(e) => handleLangChange(e.target.value)}
                      className="h-7 text-xs"
                    >
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto bg-[#F7F7F8]">{children}</main>
      </div>

      {/* Global Search / Command Palette Modal (CTRL+K) */}
      <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title="Search & Jump (CTRL+K)" size="md">
        <div className="space-y-3">
          <Input
            autoFocus
            placeholder="Search leads, customers, invoices, tasks, tickets, or #tag..."
            value={searchQ}
            onChange={(e) => {
              setSearchQ(e.target.value);
              setSearchIdx(0);
            }}
            onKeyDown={(e) => {
              if (!searchResults.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSearchIdx((i) => Math.min(searchResults.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSearchIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && searchResults[searchIdx]) {
                e.preventDefault();
                setSearchOpen(false);
                router.push(searchResults[searchIdx].href);
              }
            }}
          />
          {searchResults.length > 0 ? (
            <div className="divide-y divide-[#F3F3F4] border border-[#E8E8EC] rounded-lg max-h-80 overflow-y-auto">
              {searchResults.map((r, i) => (
                <Link
                  key={i}
                  href={r.href}
                  onClick={() => setSearchOpen(false)}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 transition-colors",
                    i === searchIdx ? "bg-[#F3F3F4]" : "hover:bg-[#F7F7F8]"
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#171717] truncate">{r.title}</p>
                    <p className="text-[11px] text-[#6E6E77] truncate">{r.subtitle}</p>
                  </div>
                  <span className="ml-3 rounded bg-[#F3F3F4] px-1.5 py-0.5 text-[10px] font-medium text-[#4B4B50]">
                    {r.type}
                  </span>
                </Link>
              ))}
            </div>
          ) : searchQ ? (
            <p className="py-6 text-center text-xs text-[#6E6E77]">No matching records found.</p>
          ) : (
            <div className="space-y-3">
              {recentSearches.length > 0 && (
                <div>
                  <p className="text-[11px] font-medium text-[#6E6E77] mb-1.5">Recent searches</p>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((q, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSearchQ(q)}
                        className="rounded-md border border-[#E8E8EC] bg-[#F7F7F8] px-2 py-1 text-xs text-[#4B4B50] hover:bg-[#ECECEE]"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="text-[11px] font-medium text-[#6E6E77] mb-1.5">Quick jump</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {QUICK_CREATE.slice(0, 9).map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-center gap-1.5 rounded-md border border-[#E8E8EC] px-2.5 py-1.5 text-xs font-medium text-[#4B4B50] hover:bg-[#F7F7F8] hover:text-[#171717]"
                    >
                      <Plus className="h-3 w-3 text-[#6E6E77]" /> New {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Quick Create Modal */}
      <Modal open={quickOpen} onClose={() => setQuickOpen(false)} title="Quick Create" size="md">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {QUICK_CREATE.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setQuickOpen(false)}
              className="flex items-center gap-2 rounded-lg border border-[#E8E8EC] px-3 py-2 text-[12.5px] font-medium text-[#171717] hover:bg-[#F7F7F8] transition-colors"
            >
              <Plus className="h-3.5 w-3.5 text-[#6E6E77]" />
              {item.label}
            </Link>
          ))}
        </div>
      </Modal>

      {/* Quick To-Do Modal (works on every page) */}
      <Modal open={todoOpen} onClose={() => setTodoOpen(false)} title="My To-Do Items" size="md">
        <div className="space-y-3">
          <form onSubmit={addTodo} className="flex items-center gap-2">
            <Input
              autoFocus
              value={newTodoText}
              onChange={(e) => setNewTodoText(e.target.value)}
              placeholder="Add a personal to-do..."
            />
            <Button type="submit" variant="primary" loading={todoBusy}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          </form>
          <div className="divide-y divide-[#F3F3F4] border border-[#E8E8EC] rounded-lg max-h-80 overflow-y-auto">
            {todos.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6E6E77]">No to-do items yet.</p>
            ) : (
              todos.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <button
                    onClick={() => toggleTodo(t.id, t.finished)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    {t.finished ? (
                      <CheckSquare className="h-4 w-4 text-[#15803D] shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-[#9B9BA3] shrink-0" />
                    )}
                    <span
                      className={cn(
                        "text-[13px] truncate",
                        t.finished ? "line-through text-[#9B9BA3]" : "text-[#171717]"
                      )}
                    >
                      {t.description}
                    </span>
                  </button>
                  <button
                    onClick={() => deleteTodo(t.id)}
                    className="p-1 text-[#9B9BA3] hover:text-[#DC2626]"
                    aria-label="Delete todo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
          <Link
            href="/todos"
            onClick={() => setTodoOpen(false)}
            className="block text-center text-xs font-medium text-[#6E6E77] hover:text-[#171717]"
          >
            Open full To-Do page →
          </Link>
        </div>
      </Modal>

      {/* Notifications Modal */}
      <Modal open={notifOpen} onClose={() => setNotifOpen(false)} title="Notifications" size="md">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#6E6E77]">{unread} unread</span>
            <Button size="xs" variant="secondary" onClick={markAllRead}>
              Mark all as read
            </Button>
          </div>
          <div className="divide-y divide-[#F3F3F4] border border-[#E8E8EC] rounded-lg">
            {notifs.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6E6E77]">You&apos;re all caught up.</p>
            ) : (
              notifs.map((n) => (
                <Link
                  key={n.id}
                  href={n.link || "/"}
                  onClick={() => setNotifOpen(false)}
                  className={cn("block px-3 py-2.5 hover:bg-[#F7F7F8]", !n.isRead && "bg-[#FAFAFB]")}
                >
                  <div className="flex items-center gap-2">
                    {!n.isRead && <span className="h-1.5 w-1.5 rounded-full bg-[#171717]" />}
                    <p className="text-[13px] font-medium text-[#171717]">{n.title}</p>
                  </div>
                  <p className="text-xs text-[#6E6E77] mt-0.5">{n.message}</p>
                </Link>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Live Timer Modal */}
      <Modal open={timerOpen} onClose={() => setTimerOpen(false)} title="Live Task Timer" size="md">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Select value={timerTaskId} onChange={(e) => setTimerTaskId(e.target.value)}>
              {timerTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
            <Button variant="primary" onClick={startTimer}>
              <Play className="h-3.5 w-3.5" /> Start
            </Button>
          </div>
          <div className="divide-y divide-[#F3F3F4] border border-[#E8E8EC] rounded-lg">
            {activeTimers.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6E6E77]">No active timers running.</p>
            ) : (
              activeTimers.map((t) => {
                const secs = Math.floor((nowTick - new Date(t.startTime).getTime()) / 1000);
                return (
                  <div key={t.id} className="flex items-center justify-between px-3 py-2.5">
                    <div>
                      <p className="text-[13px] font-medium text-[#171717]">{t.task.title}</p>
                      <p className="text-xs text-[#B91C1C] tabular-nums font-medium">
                        {formatDuration(secs)}
                      </p>
                    </div>
                    <Button size="xs" variant="danger" onClick={() => stopTimer(t.id)}>
                      <Square className="h-3 w-3" /> Stop
                    </Button>
                  </div>
                );
              })
            )}
          </div>
          <Link
            href="/tasks?tab=timesheets"
            onClick={() => setTimerOpen(false)}
            className="block text-center text-xs font-medium text-[#6E6E77] hover:text-[#171717]"
          >
            Open all timesheets →
          </Link>
        </div>
      </Modal>

      {/* Floating Logimetrix Flow Launcher */}
      {!flowOpen && pathname !== "/flow" && (
        <button
          type="button"
          onClick={() => setFlowOpen(true)}
          aria-label="Open Logimetrix Flow (CTRL+I)"
          title="Open Logimetrix Flow (CTRL+I)"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#171717] px-4 py-2.5 text-[12.5px] font-medium text-white shadow-lg transition hover:bg-[#27272A] focus:outline-none focus:ring-2 focus:ring-[#171717]/30"
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">Flow</span>
        </button>
      )}

      {/* Flow AI Drawer (CTRL+I) */}
      <FlowAssistantDrawer open={flowOpen} onClose={() => setFlowOpen(false)} />
    </div>
  );
}
