"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Square,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  GripVertical,
  Search,
} from "lucide-react";
import { Button, Card, EmptyState, Input, PageHeader, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { cn, formatDate } from "@/lib/format";
import { UrlParamSync } from "@/components/layout/UrlParamSync";

interface TodoItem {
  id: string;
  description: string;
  finished: boolean;
  sortOrder: number;
  finishedAt: string | null;
  createdAt: string;
}

type FilterKey = "all" | "pending" | "finished";

export default function TodosPage() {
  const toast = useToast();
  const [items, setItems] = useState<TodoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [search, setSearch] = useState("");
  const [newText, setNewText] = useState("");
  const [busy, setBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/todos", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to load to-do items");
      }
    } catch {
      toast.error("Unable to reach server. Please refresh.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const onSync = () => load(true);
    window.addEventListener("lmx:todos-changed", onSync);
    return () => window.removeEventListener("lmx:todos-changed", onSync);
  }, [load]);

  const notifySync = () => {
    window.dispatchEvent(new Event("lmx:todos-changed"));
  };

  async function addTodo(e: React.FormEvent) {
    e.preventDefault();
    const description = newText.trim();
    if (!description) {
      toast.error("Please enter a to-do description");
      return;
    }
    setBusy(true);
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
      setNewText("");
      if (data.item) {
        setItems((prev) => [data.item, ...prev.filter((t) => t.id !== data.item.id)]);
      } else {
        await load(true);
      }
      if (filter === "finished") setFilter("pending");
      toast.success("To-Do added");
      notifySync();
    } catch {
      toast.error("Network error while adding to-do");
    } finally {
      setBusy(false);
    }
  }

  async function toggleTodo(item: TodoItem) {
    setItems((prev) =>
      prev.map((t) =>
        t.id === item.id
          ? { ...t, finished: !t.finished, finishedAt: !t.finished ? new Date().toISOString() : null }
          : t
      )
    );
    await fetch("/api/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, finished: !item.finished }),
    });
    notifySync();
  }

  async function saveEdit(id: string) {
    const description = editingText.trim();
    if (!description) return;
    await fetch("/api/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, description }),
    });
    setEditingId(null);
    setEditingText("");
    await load();
    notifySync();
  }

  async function deleteTodo(id: string) {
    setItems((prev) => prev.filter((t) => t.id !== id));
    await fetch(`/api/todos?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    notifySync();
  }

  async function clearFinished() {
    const done = items.filter((t) => t.finished);
    if (done.length === 0) return;
    const ok = window.confirm(`Delete ${done.length} completed to-do item(s)?`);
    if (!ok) return;
    await Promise.all(
      done.map((t) => fetch(`/api/todos?id=${encodeURIComponent(t.id)}`, { method: "DELETE" }))
    );
    await load();
    notifySync();
  }

  async function handleDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const next = [...items];
    const fromIdx = next.findIndex((i) => i.id === dragId);
    const toIdx = next.findIndex((i) => i.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setItems(next);
    setDragId(null);
    await fetch("/api/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: next.map((i) => i.id) }),
    });
  }

  const pendingCount = useMemo(() => items.filter((i) => !i.finished).length, [items]);
  const finishedCount = useMemo(() => items.filter((i) => i.finished).length, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (filter === "pending" && i.finished) return false;
      if (filter === "finished" && !i.finished) return false;
      if (q && !i.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, search]);

  const completionPct = items.length ? Math.round((finishedCount / items.length) * 100) : 0;

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const f = p.get("filter");
    if (f === "all" || f === "pending" || f === "finished") setFilter(f);
  }, []);

  return (
    <div className="min-h-full bg-[#FAFAFB]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="My To-Do Items"
        subtitle={`${pendingCount} pending · ${finishedCount} completed`}
        actions={
          finishedCount > 0 ? (
            <Button variant="danger" size="sm" onClick={clearFinished}>
              <Trash2 className="h-3.5 w-3.5" /> Clear Completed ({finishedCount})
            </Button>
          ) : undefined
        }
      />

      <div className="max-w-3xl mx-auto px-6 py-5 space-y-4">
        {/* Progress Summary */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11.5px] font-medium text-[#6E6E77]">Completion Progress</p>
            <p className="text-[20px] font-semibold text-[#171717] tabular-nums leading-none">
              {completionPct}%
              <span className="ml-2 text-[12px] font-normal text-[#6E6E77]">
                {finishedCount} of {items.length} done
              </span>
            </p>
          </div>
          <div className="w-full sm:w-56 h-2 rounded-full bg-[#F1F1F3] overflow-hidden">
            <div
              className="h-full bg-[#171717] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </Card>

        {/* Add new To-Do */}
        <Card className="p-3">
          <form onSubmit={addTodo} className="flex items-center gap-2">
            <Input
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Write a personal to-do and press Enter..."
              className="h-9"
            />
            <Button type="submit" variant="primary" size="md" loading={busy}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </form>
        </Card>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            active={filter}
            onChange={(k) => setFilter(k as FilterKey)}
            tabs={[
              { key: "pending", label: "Pending", count: pendingCount },
              { key: "finished", label: "Completed", count: finishedCount },
              { key: "all", label: "All", count: items.length },
            ]}
          />
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#9B9BA3]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter to-dos..."
              className="pl-8"
            />
          </div>
        </div>

        {/* List */}
        <Card className="overflow-hidden">
          {loading ? (
            <TableSkeleton rows={5} cols={3} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<CheckSquare className="h-5 w-5" />}
              title={search ? "No matching to-dos" : filter === "pending" ? "All caught up" : "No to-do items here"}
              description={
                search
                  ? "Try clearing your search filter."
                  : "Add a personal task above to keep your day organized."
              }
            />
          ) : (
            <ul className="divide-y divide-[#F1F1F3]">
              {filtered.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <li
                    key={item.id}
                    draggable={!isEditing}
                    onDragStart={() => setDragId(item.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(item.id)}
                    className={cn(
                      "group flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-[#FAFAFB]",
                      dragId === item.id && "opacity-50"
                    )}
                  >
                    <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-[#C4C4CA] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 transition-opacity" />

                    <button
                      onClick={() => toggleTodo(item)}
                      className="shrink-0 text-[#6E6E77] hover:text-[#171717]"
                      aria-label={item.finished ? "Mark as pending" : "Mark as completed"}
                    >
                      {item.finished ? (
                        <CheckSquare className="h-4 w-4 text-[#15803D]" />
                      ) : (
                        <Square className="h-4 w-4 text-[#9B9BA3]" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            autoFocus
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveEdit(item.id);
                              if (e.key === "Escape") {
                                setEditingId(null);
                                setEditingText("");
                              }
                            }}
                            className="h-7"
                          />
                          <Button size="xs" variant="primary" onClick={() => saveEdit(item.id)}>
                            <Check className="h-3 w-3" />
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              setEditingId(null);
                              setEditingText("");
                            }}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <>
                          <p
                            onDoubleClick={() => {
                              setEditingId(item.id);
                              setEditingText(item.description);
                            }}
                            className={cn(
                              "text-[13px] break-words",
                              item.finished ? "line-through text-[#9B9BA3]" : "text-[#171717]"
                            )}
                          >
                            {item.description}
                          </p>
                          <p className="text-[11px] text-[#9B9BA3] mt-0.5 tabular-nums">
                            {item.finished && item.finishedAt
                              ? `Completed ${formatDate(item.finishedAt, true)}`
                              : `Added ${formatDate(item.createdAt)}`}
                          </p>
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 transition-opacity">
                        <button
                          onClick={() => {
                            setEditingId(item.id);
                            setEditingText(item.description);
                          }}
                          className="rounded p-1 text-[#6E6E77] hover:bg-[#ECECEE] hover:text-[#171717]"
                          aria-label="Edit todo"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteTodo(item.id)}
                          className="rounded p-1 text-[#6E6E77] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Delete todo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <p className="text-[11px] text-[#9B9BA3] text-center">
          Tip: Drag rows to reorder or double-click any item to edit inline.
        </p>
      </div>
    </div>
  );
}
