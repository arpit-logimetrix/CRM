import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "./db";

export const SESSION_COOKIE = "lmx_session";
const SECRET = process.env.SESSION_SECRET || "logimetrix-crm-local-dev-secret-change-in-production";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  roleId: string | null;
  roleName: string | null;
  permissions: Record<string, Record<string, boolean>>;
  language: string;
  jobTitle: string | null;
  desktopNotifications: boolean;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function createSessionToken(userId: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString("base64url");
  const sig = sign(payload);
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid: string;
      exp: number;
    };
    if (!data.uid || Date.now() > data.exp) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    const userId = verifySessionToken(token);
    if (!userId) return null;

    const user = await db.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user || !user.active) return null;

    let permissions: Record<string, Record<string, boolean>> = {};
    if (user.role?.permissions) {
      try {
        permissions = JSON.parse(user.role.permissions);
      } catch {
        permissions = {};
      }
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
      roleId: user.roleId,
      roleName: user.role?.name ?? (user.isAdmin ? "Administrator" : "Staff"),
      permissions,
      language: user.language,
      jobTitle: user.jobTitle,
      desktopNotifications: user.desktopNotifications,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export function hasPermission(
  user: SessionUser,
  module: string,
  action: "view" | "create" | "edit" | "delete" = "view"
): boolean {
  if (user.isAdmin) return true;
  const mod = user.permissions?.[module];
  if (!mod) return action === "view";
  return Boolean(mod[action]);
}

export async function logActivity(params: {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  module: string;
  entityId?: string | null;
  description: string;
  ipAddress?: string | null;
  metadata?: unknown;
}) {
  try {
    await db.activityLog.create({
      data: {
        userId: params.userId ?? null,
        userEmail: params.userEmail ?? null,
        action: params.action,
        module: params.module,
        entityId: params.entityId ?? null,
        description: params.description,
        ipAddress: params.ipAddress ?? null,
        metadata: params.metadata ? JSON.stringify(params.metadata) : null,
      },
    });
  } catch {
    // non-blocking audit log
  }
}

export function getClientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}
