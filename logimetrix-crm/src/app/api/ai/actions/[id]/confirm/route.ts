import { NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/auth";
import { executePendingAction } from "@/lib/ai-actions";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Action ID is required." }, { status: 400 });
  }

  const result = await executePendingAction(auth.user, id.trim(), getClientIp(req));
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, action: result.action ?? null },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    action: result.action,
    message: result.message,
  });
}
