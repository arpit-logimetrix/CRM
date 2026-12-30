import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireAuth();
  if (error) return error;

  const items = await db.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const unread = items.filter((i) => !i.isRead).length;
  return NextResponse.json({ items, unread });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = (await req.json()) as { id?: string; markAll?: boolean };
  if (body.markAll) {
    await db.notification.updateMany({ where: { userId: user.id, isRead: false }, data: { isRead: true } });
  } else if (body.id) {
    await db.notification.updateMany({ where: { id: body.id, userId: user.id }, data: { isRead: true } });
  }
  return NextResponse.json({ ok: true });
}
