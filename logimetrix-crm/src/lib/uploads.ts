import path from "path";

export const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".zip",
  ".rar",
  ".txt",
]);

export const MAX_UPLOAD_BYTES = (Number(process.env.MAX_UPLOAD_MB) || 64) * 1024 * 1024;

export function validateUpload(fileName: string, sizeBytes: number): string | null {
  const ext = path.extname(fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `File type "${ext || "unknown"}" is not allowed. Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(", ")}`;
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    return `File exceeds maximum allowed size (${process.env.MAX_UPLOAD_MB || 64} MB).`;
  }
  return null;
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}
