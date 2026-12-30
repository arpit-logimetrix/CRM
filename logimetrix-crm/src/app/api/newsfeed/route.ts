import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit")) || 10));
  const offset = Math.max(0, Number(searchParams.get("offset")) || 0);

  const [posts, total] = await Promise.all([
    db.newsfeedPost.findMany({
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      skip: offset,
      take: limit,
      include: {
        author: {
          select: { id: true, name: true, email: true, jobTitle: true, avatarUrl: true },
        },
        likes: {
          include: {
            user: {
              select: { id: true, name: true, email: true, jobTitle: true },
            },
          },
        },
        comments: {
          orderBy: { createdAt: "asc" },
          include: {
            user: {
              select: { id: true, name: true, email: true, jobTitle: true },
            },
          },
        },
      },
    }),
    db.newsfeedPost.count(),
  ]);

  const formatted = posts.map((p) => {
    let attachments: Array<{ name: string; url: string; mimeType?: string; size?: number }> = [];
    try {
      const parsed = JSON.parse(p.attachments || "[]");
      if (Array.isArray(parsed)) attachments = parsed.slice(0, 10);
    } catch {
      attachments = [];
    }
    return {
      ...p,
      attachments,
      likeCount: p.likes.length,
      likedByMe: p.likes.some((l) => l.userId === auth.user.id),
      commentCount: p.comments.length,
    };
  });

  return NextResponse.json({
    posts: formatted,
    total,
    hasMore: offset + formatted.length < total,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = String(body.action || "create");

  if (action === "toggle_like") {
    const postId = String(body.postId || "");
    if (!postId) {
      return NextResponse.json({ error: "postId is required." }, { status: 400 });
    }
    const existing = await db.newsfeedLike.findUnique({
      where: { postId_userId: { postId, userId: auth.user.id } },
    });
    let liked = false;
    if (existing) {
      await db.newsfeedLike.delete({ where: { id: existing.id } });
    } else {
      await db.newsfeedLike.create({ data: { postId, userId: auth.user.id } });
      liked = true;
    }
    const likes = await db.newsfeedLike.findMany({
      where: { postId },
      include: { user: { select: { id: true, name: true, email: true, jobTitle: true } } },
    });
    return NextResponse.json({ liked, likeCount: likes.length, likes });
  }

  if (action === "comment") {
    const postId = String(body.postId || "");
    const content = String(body.content || "").trim();
    if (!postId || !content) {
      return NextResponse.json({ error: "postId and content are required." }, { status: 400 });
    }
    const comment = await db.newsfeedComment.create({
      data: {
        postId,
        userId: auth.user.id,
        content,
      },
      include: {
        user: { select: { id: true, name: true, email: true, jobTitle: true } },
      },
    });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "create",
      module: "newsfeed",
      entityId: comment.id,
      description: `Commented on newsfeed post ${postId}`,
      ipAddress: ip,
    });
    return NextResponse.json({ comment }, { status: 201 });
  }

  if (action === "delete_comment") {
    const commentId = String(body.commentId || "");
    if (!commentId) {
      return NextResponse.json({ error: "commentId is required." }, { status: 400 });
    }
    const existing = await db.newsfeedComment.findUnique({ where: { id: commentId } });
    if (!existing) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }
    if (existing.userId !== auth.user.id && !auth.user.isAdmin) {
      return NextResponse.json({ error: "Not permitted to delete this comment." }, { status: 403 });
    }
    await db.newsfeedComment.delete({ where: { id: commentId } });
    await logActivity({
      userId: auth.user.id,
      userEmail: auth.user.email,
      action: "delete",
      module: "newsfeed",
      entityId: commentId,
      description: `Deleted newsfeed comment`,
      ipAddress: ip,
    });
    return NextResponse.json({ deleted: true });
  }

  // Default: create post
  const content = String(body.content || "").trim();
  const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (rawAttachments.length > 10) {
    return NextResponse.json({ error: "Maximum 10 attachments allowed per post." }, { status: 400 });
  }
  if (!content && rawAttachments.length === 0) {
    return NextResponse.json({ error: "Post content or at least one attachment is required." }, { status: 400 });
  }

  const sanitizedAttachments = rawAttachments.slice(0, 10).map((a: Record<string, unknown>) => ({
    name: String(a.name || a.fileName || "attachment"),
    url: String(a.url || a.fileUrl || ""),
    mimeType: String(a.mimeType || "application/octet-stream"),
    size: Number(a.size || a.sizeBytes || 0),
  }));

  const post = await db.newsfeedPost.create({
    data: {
      authorId: auth.user.id,
      content,
      pinned: Boolean(body.pinned) && auth.user.isAdmin,
      attachments: JSON.stringify(sanitizedAttachments),
    },
    include: {
      author: { select: { id: true, name: true, email: true, jobTitle: true, avatarUrl: true } },
      likes: { include: { user: { select: { id: true, name: true, email: true, jobTitle: true } } } },
      comments: { include: { user: { select: { id: true, name: true, email: true, jobTitle: true } } } },
    },
  });

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "create",
    module: "newsfeed",
    entityId: post.id,
    description: `Published newsfeed post`,
    ipAddress: ip,
  });

  return NextResponse.json(
    {
      post: {
        ...post,
        attachments: sanitizedAttachments,
        likeCount: 0,
        likedByMe: false,
        commentCount: 0,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "Post id is required." }, { status: 400 });
  }

  const existing = await db.newsfeedPost.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Post not found." }, { status: 404 });
  }

  const data: { pinned?: boolean; content?: string } = {};
  if (typeof body.pinned === "boolean") {
    data.pinned = body.pinned;
  }
  if (typeof body.content === "string") {
    if (existing.authorId !== auth.user.id && !auth.user.isAdmin) {
      return NextResponse.json({ error: "Not permitted to edit this post." }, { status: 403 });
    }
    data.content = body.content.trim();
  }

  const updated = await db.newsfeedPost.update({
    where: { id },
    data,
    include: {
      author: { select: { id: true, name: true, email: true, jobTitle: true, avatarUrl: true } },
      likes: { include: { user: { select: { id: true, name: true, email: true, jobTitle: true } } } },
      comments: {
        orderBy: { createdAt: "asc" },
        include: { user: { select: { id: true, name: true, email: true, jobTitle: true } } },
      },
    },
  });

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "update",
    module: "newsfeed",
    entityId: id,
    description:
      typeof body.pinned === "boolean"
        ? `${body.pinned ? "Pinned" : "Unpinned"} newsfeed post`
        : "Updated newsfeed post",
    ipAddress: ip,
  });

  let attachments: unknown[] = [];
  try {
    attachments = JSON.parse(updated.attachments || "[]");
  } catch {
    attachments = [];
  }

  return NextResponse.json({
    post: {
      ...updated,
      attachments,
      likeCount: updated.likes.length,
      likedByMe: updated.likes.some((l) => l.userId === auth.user.id),
      commentCount: updated.comments.length,
    },
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Post id is required." }, { status: 400 });
  }

  const existing = await db.newsfeedPost.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Post not found." }, { status: 404 });
  }
  if (existing.authorId !== auth.user.id && !auth.user.isAdmin) {
    return NextResponse.json({ error: "Not permitted to delete this post." }, { status: 403 });
  }

  await db.newsfeedPost.delete({ where: { id } });
  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "delete",
    module: "newsfeed",
    entityId: id,
    description: "Deleted newsfeed post",
    ipAddress: ip,
  });

  return NextResponse.json({ deleted: true });
}
