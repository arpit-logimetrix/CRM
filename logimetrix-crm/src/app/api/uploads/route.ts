import { NextRequest, NextResponse } from "next/server";
import path from "path";
import crypto from "crypto";
import { mkdir, writeFile, unlink } from "fs/promises";
import { db } from "@/lib/db";
import { requireAuth, logActivity, getClientIp } from "@/lib/auth";
import { validateUpload, sanitizeFileName } from "@/lib/uploads";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }

  const entityType = String(formData.get("entityType") || "media").slice(0, 40);
  const entityIdRaw = formData.get("entityId");
  const entityId = entityIdRaw ? String(entityIdRaw).slice(0, 100) : null;

  const validationError = validateUpload(file.name, file.size);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const safeName = sanitizeFileName(file.name);
  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const storedName = `${uniquePrefix}-${safeName}`;

  await mkdir(UPLOAD_DIR, { recursive: true });
  const targetPath = path.join(UPLOAD_DIR, storedName);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(targetPath, buffer);

  const fileUrl = `/uploads/${storedName}`;
  const attachment = await db.attachment.create({
    data: {
      entityType,
      entityId,
      fileName: file.name,
      fileUrl,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      externalLink: false,
      uploadedById: auth.user.id,
    },
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
  });

  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "create",
    module: "uploads",
    entityId: attachment.id,
    description: `Uploaded file "${file.name}" (${entityType})`,
    ipAddress: ip,
  });

  return NextResponse.json(
    {
      attachment,
      file: {
        id: attachment.id,
        name: attachment.fileName,
        url: attachment.fileUrl,
        mimeType: attachment.mimeType,
        size: attachment.sizeBytes,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const ip = getClientIp(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Attachment id is required." }, { status: 400 });
  }

  const existing = await db.attachment.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }
  if (existing.uploadedById && existing.uploadedById !== auth.user.id && !auth.user.isAdmin) {
    return NextResponse.json({ error: "Not permitted to delete this file." }, { status: 403 });
  }

  if (!existing.externalLink && existing.fileUrl.startsWith("/uploads/")) {
    const baseName = path.basename(existing.fileUrl);
    const fullPath = path.join(UPLOAD_DIR, baseName);
    if (fullPath.startsWith(UPLOAD_DIR)) {
      try {
        await unlink(fullPath);
      } catch {
        // file may already be missing on disk
      }
    }
  }

  await db.attachment.delete({ where: { id } });
  await logActivity({
    userId: auth.user.id,
    userEmail: auth.user.email,
    action: "delete",
    module: "uploads",
    entityId: id,
    description: `Deleted file "${existing.fileName}"`,
    ipAddress: ip,
  });

  return NextResponse.json({ deleted: true });
}
