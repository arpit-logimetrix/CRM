import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireAuth();
  if (error) return error;

  const items = await db.todoItem.findMany({
    where: { userId: user.id },
    orderBy: [{ finished: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
  });
  return NextResponse.json({ items, pending: items.filter((i) => !i.finished).length });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { description } = (await req.json()) as { description?: string };
  if (!description?.trim()) return NextResponse.json({ error: "Description required" }, { status: 400 });

  const item = await db.todoItem.create({
    data: { userId: user.id, description: description.trim() },
  });
  return NextResponse.json({ item }, { status: 201 });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = (await req.json()) as { id?: string; finished?: boolean; description?: string; order?: string[] };
  if (Array.isArray(body.order)) {
    await Promise.all(
      body.order.map((id, idx) =>
        db.todoItem.updateMany({ where: { id, userId: user.id }, data: { sortOrder: idx } })
      )
    );
    return NextResponse.json({ ok: true });
  }
  if (!body.id) return NextResponse.json({ error: "ID required" }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (typeof body.finished === "boolean") {
    data.finished = body.finished;
    data.finishedAt = body.finished ? new Date() : null;
  }
  if (typeof body.description === "string") {
    data.description = body.description.trim();
  }
  await db.todoItem.updateMany({ where: { id: body.id, userId: user.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

  await db.todoItem.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
