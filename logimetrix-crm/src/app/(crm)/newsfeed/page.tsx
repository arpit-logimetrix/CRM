"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pin,
  PinOff,
  Trash2,
  Heart,
  MessageSquare,
  Paperclip,
  Send,
  X,
  FileText,
  Download,
  Newspaper,
} from "lucide-react";
import { Button, Card, EmptyState, Modal, PageHeader, Textarea, Input, Badge } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { cn, formatDate } from "@/lib/format";

interface UserRef {
  id: string;
  name: string;
  email: string;
  jobTitle?: string | null;
  avatarUrl?: string | null;
}

interface PostAttachment {
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
}

interface NewsfeedComment {
  id: string;
  postId: string;
  userId: string;
  content: string;
  createdAt: string;
  user: UserRef;
}

interface NewsfeedPost {
  id: string;
  authorId: string;
  author: UserRef;
  content: string;
  pinned: boolean;
  attachments: PostAttachment[];
  createdAt: string;
  likes: { id: string; userId: string; user: UserRef }[];
  comments: NewsfeedComment[];
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
}

function initials(name: string) {
  return (name || "?")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatBytes(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(att: PostAttachment) {
  return (att.mimeType || "").startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(att.url);
}

export default function NewsfeedPage() {
  const toast = useToast();
  const [posts, setPosts] = useState<NewsfeedPost[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer
  const [content, setContent] = useState("");
  const [attachments, setAttachments] = useState<PostAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Comments UI state
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [submittingComment, setSubmittingComment] = useState<Record<string, boolean>>({});

  // Who liked modal
  const [likesModalPost, setLikesModalPost] = useState<NewsfeedPost | null>(null);

  const loadPosts = useCallback(async (offset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/newsfeed?limit=10&offset=${offset}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load newsfeed.");
      setPosts((prev) => (append ? [...prev, ...(data.posts || [])] : data.posts || []));
      setTotal(data.total || 0);
      setHasMore(Boolean(data.hasMore));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load newsfeed.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadPosts(0, false);
  }, [loadPosts]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (attachments.length + files.length > 10) {
      toast.error("Maximum 10 attachments allowed per post.");
      setError("Maximum 10 attachments allowed per post.");
      e.target.value = "";
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const uploaded: PostAttachment[] = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entityType", "newsfeed");
        const res = await fetch("/api/uploads", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Failed to upload ${file.name}`);
        uploaded.push({
          name: data.file.name,
          url: data.file.url,
          mimeType: data.file.mimeType,
          size: data.file.size,
        });
      }
      setAttachments((prev) => [...prev, ...uploaded].slice(0, 10));
      toast.success(`${uploaded.length} file${uploaded.length === 1 ? "" : "s"} uploaded.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim() && attachments.length === 0) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch("/api/newsfeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", content: content.trim(), attachments }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish post.");
      setContent("");
      setAttachments([]);
      toast.success("Post published.");
      await loadPosts(0, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to publish post.";
      setError(msg);
      toast.error(msg);
    } finally {
      setPosting(false);
    }
  }

  async function handleTogglePin(post: NewsfeedPost) {
    try {
      const res = await fetch("/api/newsfeed", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: post.id, pinned: !post.pinned }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not update pin.");
      }
      toast.success(post.pinned ? "Post unpinned." : "Post pinned.");
      await loadPosts(0, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not update pin.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleDeletePost(postId: string) {
    if (!confirm("Delete this post?")) return;
    try {
      const res = await fetch(`/api/newsfeed?id=${encodeURIComponent(postId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete post.");
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setTotal((t) => Math.max(0, t - 1));
      toast.success("Post deleted.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete post.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleToggleLike(postId: string) {
    try {
      const res = await fetch("/api/newsfeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_like", postId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to toggle like.");
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, likedByMe: data.liked, likeCount: data.likeCount, likes: data.likes }
            : p
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to toggle like.";
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleAddComment(postId: string) {
    const text = (commentDrafts[postId] || "").trim();
    if (!text) return;
    setSubmittingComment((prev) => ({ ...prev, [postId]: true }));
    try {
      const res = await fetch("/api/newsfeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "comment", postId, content: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add comment.");
      setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, comments: [...p.comments, data.comment], commentCount: p.commentCount + 1 }
            : p
        )
      );
      toast.success("Comment added.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to add comment.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [postId]: false }));
    }
  }

  async function handleDeleteComment(postId: string, commentId: string) {
    try {
      const res = await fetch("/api/newsfeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_comment", commentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete comment.");
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: p.comments.filter((c) => c.id !== commentId),
                commentCount: Math.max(0, p.commentCount - 1),
              }
            : p
        )
      );
      toast.success("Comment deleted.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete comment.";
      setError(msg);
      toast.error(msg);
    }
  }

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <PageHeader
        title="Newsfeed"
        subtitle={`Internal team updates & collaboration · ${total} post${total === 1 ? "" : "s"}`}
      />

      <div className="mx-auto max-w-3xl px-6 py-6 space-y-4">
        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setError(null)} className="ml-2 hover:opacity-70">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Composer */}
        <Card className="p-4">
          <form onSubmit={handleCreatePost} className="space-y-3">
            <Textarea
              rows={3}
              placeholder="Share an update, announcement, milestone, or file with the team..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.url}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E8E8EC] bg-[#F7F7F8] px-2.5 py-1 text-xs text-[#171717]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#6E6E77]" />
                    <span className="max-w-[180px] truncate">{att.name}</span>
                    {att.size ? (
                      <span className="text-[11px] text-[#6E6E77] tabular-nums">
                        {formatBytes(att.size)}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Remove attachment ${att.name}`}
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#6E6E77] hover:text-[#DC2626]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  loading={uploading}
                  onClick={() => fileRef.current?.click()}
                  disabled={attachments.length >= 10}
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Attach ({attachments.length}/10)
                </Button>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={posting}
                disabled={!content.trim() && attachments.length === 0}
              >
                <Send className="h-3.5 w-3.5" />
                Post Update
              </Button>
            </div>
          </form>
        </Card>

        {/* Feed List */}
        {loading ? (
          <CardGridSkeleton count={4} />
        ) : posts.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Newspaper className="h-5 w-5" />}
              title="No updates yet"
              description="Post the first team announcement or share project files above."
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {posts.map((post) => {
              const commentsOpen = Boolean(expandedComments[post.id]) || post.comments.length > 0;
              return (
                <Card
                  key={post.id}
                  className={cn("p-4", post.pinned && "border-[#171717]/30 bg-[#FCFCFC]")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#171717] text-[11px] font-medium text-white">
                        {initials(post.author.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-medium text-[#171717] truncate">
                            {post.author.name}
                          </span>
                          {post.author.jobTitle && (
                            <span className="text-[11px] text-[#6E6E77] truncate">
                              {post.author.jobTitle}
                            </span>
                          )}
                          {post.pinned && (
                            <Badge tone="neutral">
                              <Pin className="h-2.5 w-2.5 mr-1" /> Pinned
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-[#6E6E77] tabular-nums">
                          {formatDate(post.createdAt, true)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label={post.pinned ? "Unpin post" : "Pin post"}
                        title={post.pinned ? "Unpin post" : "Pin post"}
                        onClick={() => handleTogglePin(post)}
                      >
                        {post.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label="Delete post"
                        title="Delete post"
                        onClick={() => handleDeletePost(post.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                      </Button>
                    </div>
                  </div>

                  {post.content && (
                    <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-[#171717]">
                      {post.content}
                    </p>
                  )}

                  {post.attachments.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {post.attachments.filter(isImage).map((att, i) => (
                          <a
                            key={`${att.url}-img-${i}`}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-md border border-[#E8E8EC] bg-[#F7F7F8]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={att.url}
                              alt={att.name}
                              className="h-44 w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {post.attachments.filter((a) => !isImage(a)).map((att, i) => (
                          <a
                            key={`${att.url}-file-${i}`}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#E8E8EC] bg-[#F7F7F8] px-2.5 py-1.5 text-xs text-[#171717] hover:bg-[#F3F3F3]"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#6E6E77]" />
                            <span className="max-w-[200px] truncate">{att.name}</span>
                            <Download className="h-3 w-3 text-[#6E6E77]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions bar */}
                  <div className="mt-3 flex items-center gap-4 border-t border-[#F0F0F0] pt-2.5">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(post.id)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                          post.likedByMe
                            ? "bg-[#FEF2F2] text-[#DC2626]"
                            : "text-[#525252] hover:bg-[#F3F3F3]"
                        )}
                      >
                        <Heart className={cn("h-3.5 w-3.5", post.likedByMe && "fill-current")} />
                        {post.likedByMe ? "Liked" : "Like"}
                      </button>
                      {post.likeCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setLikesModalPost(post)}
                          className="text-xs text-[#6E6E77] hover:text-[#171717] hover:underline tabular-nums px-1"
                        >
                          {post.likeCount}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#525252] hover:bg-[#F3F3F3]"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Comments
                      <span className="tabular-nums text-[#6E6E77]">{post.commentCount}</span>
                    </button>
                  </div>

                  {/* Comments */}
                  {commentsOpen && (
                    <div className="mt-3 space-y-2 border-t border-[#F0F0F0] pt-3">
                      {post.comments.map((c) => (
                        <div key={c.id} className="flex items-start justify-between gap-2 rounded-md bg-[#F7F7F8] px-3 py-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-[#171717]">{c.user.name}</span>
                              <span className="text-[11px] text-[#6E6E77] tabular-nums">
                                {formatDate(c.createdAt, true)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#333333] whitespace-pre-wrap">{c.content}</p>
                          </div>
                          <button
                            type="button"
                            aria-label="Delete comment"
                            onClick={() => handleDeleteComment(post.id, c.id)}
                            className="text-[#A3A3A3] hover:text-[#DC2626] shrink-0"
                            title="Delete comment"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}

                      <div className="flex items-center gap-2 pt-1">
                        <Input
                          placeholder="Write a comment..."
                          value={commentDrafts[post.id] || ""}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              handleAddComment(post.id);
                            }
                          }}
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={submittingComment[post.id]}
                          onClick={() => handleAddComment(post.id)}
                        >
                          Reply
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="secondary"
                  loading={loadingMore}
                  onClick={() => loadPosts(posts.length, true)}
                >
                  Load more posts
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Who liked modal */}
      <Modal
        open={Boolean(likesModalPost)}
        onClose={() => setLikesModalPost(null)}
        title={`Liked by (${likesModalPost?.likeCount ?? 0})`}
        size="sm"
      >
        <div className="space-y-2">
          {likesModalPost?.likes.map((l) => (
            <div key={l.id} className="flex items-center gap-2.5 rounded-md border border-[#E8E8EC] px-3 py-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F4F5] text-[11px] font-medium text-[#171717]">
                {initials(l.user.name)}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[#171717] truncate">{l.user.name}</p>
                <p className="text-[11px] text-[#6E6E77] truncate">{l.user.jobTitle || l.user.email}</p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
