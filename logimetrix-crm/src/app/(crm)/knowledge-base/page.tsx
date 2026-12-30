"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  BookOpen,
  Plus,
  Search,
  Eye,
  ThumbsUp,
  ThumbsDown,
  Pencil,
  Trash2,
  Globe,
  FileText,
  X,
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
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/format";

interface KBArticle {
  id: string;
  title: string;
  slug: string;
  category: string;
  content: string;
  published: boolean;
  views: number;
  helpful: number;
  notHelpful: number;
  createdAt: string;
  updatedAt: string;
}

const emptyForm = {
  title: "",
  slug: "",
  category: "General",
  content: "",
  published: true,
};

export default function KnowledgeBasePage() {
  const toast = useToast();
  const [articles, setArticles] = useState<KBArticle[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    publishedCount: 0,
    draftCount: 0,
    totalViews: 0,
    totalHelpful: 0,
  });
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [publishedFilter, setPublishedFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<KBArticle | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [readerArticle, setReaderArticle] = useState<KBArticle | null>(null);
  const [votedIds, setVotedIds] = useState<Record<string, "up" | "down">>({});

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    if (publishedFilter !== "all") params.set("published", publishedFilter);

    const res = await fetch(`/api/kb?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setArticles(data.articles || []);
      setCategories(data.categories || []);
      setStats(
        data.stats || {
          total: 0,
          publishedCount: 0,
          draftCount: 0,
          totalViews: 0,
          totalHelpful: 0,
        }
      );
    }
    setLoading(false);
  }, [q, categoryFilter, publishedFilter]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  }

  function openEdit(a: KBArticle) {
    setEditing(a);
    setForm({
      title: a.title,
      slug: a.slug,
      category: a.category,
      content: a.content,
      published: a.published,
    });
    setFormOpen(true);
  }

  async function saveArticle(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const method = editing ? "PATCH" : "POST";
      const payload = editing ? { ...form, id: editing.id } : form;
      const res = await fetch("/api/kb", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        toast.success(editing ? "Article updated." : "Article created.");
        setFormOpen(false);
        await load();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to save article.");
      }
    } catch {
      toast.error("Network error while saving article.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(a: KBArticle) {
    try {
      const res = await fetch("/api/kb", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: a.id, action: "toggle_publish" }),
      });
      if (res.ok) {
        toast.success(a.published ? "Article moved to drafts." : "Article published.");
        await load();
      } else {
        toast.error("Failed to update article status.");
      }
    } catch {
      toast.error("Network error while updating status.");
    }
  }

  async function deleteArticle(id: string) {
    if (!confirm("Delete this knowledge base article?")) return;
    try {
      const res = await fetch(`/api/kb?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Article deleted.");
        if (readerArticle?.id === id) setReaderArticle(null);
        await load();
      } else {
        toast.error("Failed to delete article.");
      }
    } catch {
      toast.error("Network error while deleting article.");
    }
  }

  async function openReader(a: KBArticle) {
    setReaderArticle(a);
    const res = await fetch("/api/kb", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: a.id, action: "view" }),
    });
    if (res.ok) {
      const data = await res.json();
      setReaderArticle(data.article);
      setArticles((prev) => prev.map((x) => (x.id === a.id ? data.article : x)));
    }
  }

  async function vote(a: KBArticle, dir: "up" | "down") {
    if (votedIds[a.id]) return;
    try {
      const res = await fetch("/api/kb", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: a.id, action: "vote", vote: dir }),
      });
      if (res.ok) {
        const data = await res.json();
        setVotedIds((prev) => ({ ...prev, [a.id]: dir }));
        setReaderArticle(data.article);
        setArticles((prev) => prev.map((x) => (x.id === a.id ? data.article : x)));
        toast.info("Thanks for your feedback.");
      } else {
        toast.error("Failed to submit vote.");
      }
    } catch {
      toast.error("Network error while submitting vote.");
    }
  }

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Knowledge Base"
        subtitle="Internal SOPs, customer FAQs, and self-service help articles"
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> New Article
          </Button>
        }
      />

      <div className="p-6 space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4">
            <p className="text-xs text-[#6E6E77]">Total Articles</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">{stats.total}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#6E6E77]">Published</p>
            <p className="mt-1 text-xl font-semibold text-[#15803D] tabular-nums">
              {stats.publishedCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#6E6E77]">Total Views</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
              {stats.totalViews}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-[#6E6E77]">Helpful Votes</p>
            <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
              {stats.totalHelpful}
            </p>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
            <Input
              placeholder="Search articles..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="w-44">
            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-36">
            <Select value={publishedFilter} onChange={(e) => setPublishedFilter(e.target.value)}>
              <option value="all">All Status</option>
              <option value="true">Published</option>
              <option value="false">Draft</option>
            </Select>
          </div>
          {(categoryFilter !== "all" || publishedFilter !== "all" || q) && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setCategoryFilter("all");
                setPublishedFilter("all");
                setQ("");
              }}
            >
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        {/* Articles Grid */}
        {loading ? (
          <CardGridSkeleton count={6} />
        ) : articles.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="No articles found"
              description="Write helpful documentation for customers and internal staff."
              action={
                <Button variant="primary" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" /> Create Article
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {articles.map((a) => (
              <Card
                key={a.id}
                className="flex flex-col justify-between p-4 hover:border-[#A3A3A3] transition-colors"
              >
                <div
                  className="cursor-pointer space-y-2"
                  onClick={() => openReader(a)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="neutral">{a.category}</Badge>
                    <Badge tone={a.published ? "green" : "amber"}>
                      {a.published ? "Published" : "Draft"}
                    </Badge>
                  </div>
                  <h3 className="text-[14px] font-semibold text-[#171717] leading-snug">
                    {a.title}
                  </h3>
                  <p className="text-xs text-[#6E6E77] line-clamp-3">{a.content}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#E8E8EC] flex items-center justify-between text-[11px] text-[#6E6E77]">
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {a.views}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="h-3.5 w-3.5" /> {a.helpful}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={a.published ? `Unpublish ${a.title}` : `Publish ${a.title}`}
                      title={a.published ? "Unpublish" : "Publish"}
                      onClick={() => togglePublish(a)}
                    >
                      {a.published ? (
                        <FileText className="h-3.5 w-3.5" />
                      ) : (
                        <Globe className="h-3.5 w-3.5 text-[#15803D]" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Edit ${a.title}`}
                      title="Edit article"
                      onClick={() => openEdit(a)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Delete ${a.title}`}
                      title="Delete article"
                      onClick={() => deleteArticle(a.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Article Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Article" : "New Knowledge Base Article"}
        size="lg"
      >
        <form onSubmit={saveArticle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Title" required className="sm:col-span-2">
              <Input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. How to reset your password"
              />
            </Field>
            <Field label="Category" required>
              <Input
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="General, Billing, Onboarding…"
                list="kb-categories"
              />
              <datalist id="kb-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Slug (optional)">
              <Input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="auto-generated-from-title"
              />
            </Field>
            <Field label="Content" required className="sm:col-span-2">
              <Textarea
                required
                rows={10}
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Write step-by-step instructions or documentation..."
              />
            </Field>
            <label className="inline-flex items-center gap-2 text-xs text-[#525252] sm:col-span-2">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
              />
              Publish immediately
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editing ? "Save Changes" : "Create Article"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reader Modal */}
      <Modal
        open={Boolean(readerArticle)}
        onClose={() => setReaderArticle(null)}
        title={readerArticle?.title || "Article"}
        size="lg"
      >
        {readerArticle && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6E77]">
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{readerArticle.category}</Badge>
                <Badge tone={readerArticle.published ? "green" : "amber"}>
                  {readerArticle.published ? "Published" : "Draft"}
                </Badge>
                <span className="tabular-nums">{readerArticle.views} views</span>
              </div>
              <span className="tabular-nums">Updated {formatDate(readerArticle.updatedAt)}</span>
            </div>

            <div className="rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-5 text-[13px] leading-relaxed text-[#171717] whitespace-pre-wrap">
              {readerArticle.content}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8E8EC]">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#525252]">Was this article helpful?</span>
                <Button
                  size="xs"
                  variant={votedIds[readerArticle.id] === "up" ? "primary" : "secondary"}
                  disabled={Boolean(votedIds[readerArticle.id])}
                  onClick={() => vote(readerArticle, "up")}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span className="tabular-nums">{readerArticle.helpful}</span>
                </Button>
                <Button
                  size="xs"
                  variant={votedIds[readerArticle.id] === "down" ? "danger" : "secondary"}
                  disabled={Boolean(votedIds[readerArticle.id])}
                  onClick={() => vote(readerArticle, "down")}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span className="tabular-nums">{readerArticle.notHelpful}</span>
                </Button>
              </div>
              <Button size="xs" onClick={() => openEdit(readerArticle)}>
                <Pencil className="h-3.5 w-3.5" /> Edit Article
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
