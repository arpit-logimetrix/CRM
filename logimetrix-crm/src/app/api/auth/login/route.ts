import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  createSessionToken,
  getClientIp,
  logActivity,
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const { email, password } = (await req.json()) as { email?: string; password?: string };
    const ip = getClientIp(req);
    const normalizedEmail = (email || "").trim().toLowerCase();

    if (!normalizedEmail || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const user = await db.user.findUnique({ where: { email: normalizedEmail } });
    if (!user || !user.active) {
      await logActivity({
        userEmail: normalizedEmail,
        action: "login_failed",
        module: "auth",
        description: `Failed login attempt for ${normalizedEmail}`,
        ipAddress: ip,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      await logActivity({
        userId: user.id,
        userEmail: normalizedEmail,
        action: "login_failed",
        module: "auth",
        description: `Incorrect password for ${normalizedEmail}`,
        ipAddress: ip,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const token = createSessionToken(user.id);
    await logActivity({
      userId: user.id,
      userEmail: user.email,
      action: "login",
      module: "auth",
      description: `${user.name} signed in`,
      ipAddress: ip,
    });

    const res = NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email, isAdmin: user.isAdmin },
    });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Unable to sign in right now." }, { status: 500 });
  }
}
