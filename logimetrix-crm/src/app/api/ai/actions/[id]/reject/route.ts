import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { rejectPendingAction } from "@/lib/ai-actions";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Action ID is required." }, { status: 400 });
  }

  const result = await rejectPendingAction(auth.user, id.trim());
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, action: result.action ?? null },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    action: result.action,
  });
}
