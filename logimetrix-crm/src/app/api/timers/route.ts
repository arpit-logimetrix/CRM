import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  const { user, error } = await requireAuth();
  if (error) return error;

  const active = await db.timesheet.findMany({
    where: { userId: user.id, endTime: null },
    include: { task: { select: { id: true, title: true } } },
    orderBy: { startTime: "desc" },
  });
  const tasks = await db.task.findMany({
    where: { status: { not: "Complete" } },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  return NextResponse.json({ active, tasks });
}

export async function POST(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { taskId, note } = (await req.json()) as { taskId?: string; note?: string };
  if (!taskId) return NextResponse.json({ error: "Select a task first" }, { status: 400 });

  const sheet = await db.timesheet.create({
    data: { taskId, userId: user.id, note: note || null, startTime: new Date() },
    include: { task: { select: { id: true, title: true } } },
  });
  return NextResponse.json({ sheet }, { status: 201 });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const { id } = (await req.json()) as { id?: string };
  if (!id) return NextResponse.json({ error: "Timer id required" }, { status: 400 });

  await db.timesheet.updateMany({
    where: { id, userId: user.id, endTime: null },
    data: { endTime: new Date() },
  });
  return NextResponse.json({ ok: true });
}
