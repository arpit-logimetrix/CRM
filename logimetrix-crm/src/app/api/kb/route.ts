import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80) || "article";
}

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  const root = toSlug(base);
  let candidate = root;
  let i = 2;
  while (true) {
    const existing = await db.kBArticle.findUnique({ where: { slug: candidate } });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${root}-${i++}`;
  }
}

export async function GET(req: Request) {
  const { error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const category = searchParams.get("category") || "";
  const published = searchParams.get("published") || "all";

  const where: Record<string, unknown> = {};
  if (category && category !== "all") where.category = category;
  if (published === "true") where.published = true;
  if (published === "false") where.published = false;
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { content: { contains: q } },
      { category: { contains: q } },
      { slug: { contains: q } },
    ];
  }

  const [articles, allArticles] = await Promise.all([
    db.kBArticle.findMany({ where, orderBy: { updatedAt: "desc" } }),
    db.kBArticle.findMany({
      select: { category: true, published: true, views: true, helpful: true, notHelpful: true },
    }),
  ]);

  const categories = Array.from(new Set(allArticles.map((a) => a.category))).sort();
  const totalViews = allArticles.reduce((s, a) => s + a.views, 0);
  const totalHelpful = allArticles.reduce((s, a) => s + a.helpful, 0);
  const totalNotHelpful = allArticles.reduce((s, a) => s + a.notHelpful, 0);
  const publishedCount = allArticles.filter((a) => a.published).length;

  return NextResponse.json({
    articles,
    categories,
    stats: {
      total: allArticles.length,
      publishedCount,
      draftCount: allArticles.length - publishedCount,
      totalViews,
      totalHelpful,
      totalNotHelpful,
    },
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const { title, slug, category, content, published } = body;

  if (!title?.trim() || !content?.trim()) {
    return NextResponse.json({ error: "Title and content are required." }, { status: 400 });
  }

  try {
    const finalSlug = await uniqueSlug(slug?.trim() || title.trim());
    const article = await db.kBArticle.create({
      data: {
        title: title.trim(),
        slug: finalSlug,
        category: category?.trim() || "General",
        content: content.trim(),
        published: published !== undefined ? Boolean(published) : true,
      },
    });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "create",
      module: "kb",
      entityId: article.id,
      description: `Created KB article "${article.title}"`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ article }, { status: 201 });
  } catch (err) {
    console.error("POST /api/kb error:", err);
    return NextResponse.json({ error: "Failed to create article." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const { id, action = "update" } = body;
  if (!id) return NextResponse.json({ error: "Article id is required." }, { status: 400 });
  const ip = getClientIp(req);

  try {
    if (action === "view") {
      const article = await db.kBArticle.update({
        where: { id },
        data: { views: { increment: 1 } },
      });
      return NextResponse.json({ article });
    }

    if (action === "vote") {
      const vote = body.vote === "down" ? "notHelpful" : "helpful";
      const article = await db.kBArticle.update({
        where: { id },
        data: vote === "helpful" ? { helpful: { increment: 1 } } : { notHelpful: { increment: 1 } },
      });
      return NextResponse.json({ article });
    }

    if (action === "toggle_publish") {
      const existing = await db.kBArticle.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Article not found." }, { status: 404 });
      const article = await db.kBArticle.update({
        where: { id },
        data: { published: !existing.published },
      });
      await logActivity({
        userId: user.id,
        userEmail: user.email,
        action: "update",
        module: "kb",
        entityId: article.id,
        description: `${article.published ? "Published" : "Unpublished"} KB article "${article.title}"`,
        ipAddress: ip,
      });
      return NextResponse.json({ article });
    }

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = String(body.title).trim();
    if (body.category !== undefined) data.category = String(body.category).trim() || "General";
    if (body.content !== undefined) data.content = String(body.content).trim();
    if (body.published !== undefined) data.published = Boolean(body.published);
    if (body.slug !== undefined && String(body.slug).trim()) {
      data.slug = await uniqueSlug(String(body.slug).trim(), id);
    }

    const article = await db.kBArticle.update({ where: { id }, data });

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "update",
      module: "kb",
      entityId: article.id,
      description: `Updated KB article "${article.title}"`,
      ipAddress: ip,
    });

    return NextResponse.json({ article });
  } catch (err) {
    console.error("PATCH /api/kb error:", err);
    return NextResponse.json({ error: "Failed to update article." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id") || "";
  if (!id) {
    try {
      const body = await req.json();
      id = body.id || "";
    } catch {
      // ignore empty body
    }
  }
  if (!id) return NextResponse.json({ error: "Article id is required." }, { status: 400 });

  try {
    const article = await db.kBArticle.delete({ where: { id } });
    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "delete",
      module: "kb",
      entityId: id,
      description: `Deleted KB article "${article.title}"`,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/kb error:", err);
    return NextResponse.json({ error: "Failed to delete article." }, { status: 500 });
  }
}
