import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, requireAuth } from "@/lib/auth";
import { SUPPORTED_LANGUAGES } from "@/lib/format";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({ user });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireAuth();
  if (error) return error;

  const body = (await req.json()) as { language?: string; desktopNotifications?: boolean };
  const data: Record<string, unknown> = {};

  if (typeof body.language === "string") {
    const valid = SUPPORTED_LANGUAGES.some((l) => l.code === body.language);
    if (!valid) {
      return NextResponse.json({ error: "Unsupported language code." }, { status: 400 });
    }
    data.language = body.language;
  }
  if (typeof body.desktopNotifications === "boolean") {
    data.desktopNotifications = body.desktopNotifications;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: true });
  }

  await db.user.update({ where: { id: user.id }, data });
  return NextResponse.json({ ok: true, ...data });
}
