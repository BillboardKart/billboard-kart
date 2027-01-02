// api/src/lib/storage.ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET ?? "billboard-media";

/** Client-side file validation failure (bad type/size) — maps to HTTP 400. */
export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageValidationError";
  }
}

/** Supabase Storage API failure (bucket missing, RLS denial, network) — maps to HTTP 502. */
export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/**
 * Shared file-size limit for every upload (photos and documents).
 * Mirrors `MAX_FILE_SIZE_BYTES` in `apps/web/lib/file-validation.ts` —
 * the apps are separate runtimes, so the constant/message are duplicated
 * here as the server-side source of truth; keep them in sync.
 */
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const FILE_SIZE_ERROR_MESSAGE =
  "File size exceeds the 5 MB limit. Please upload a smaller file.";

function assertWithinFileSizeLimit(file: File): void {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new StorageValidationError(FILE_SIZE_ERROR_MESSAGE);
  }
}

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const ALLOWED_DOC_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

/**
 * Creates a Supabase client authenticated with the user's JWT.
 * Used for storage uploads that require an authenticated session.
 */
function createAuthedClient(token: string): SupabaseClient {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };
  return map[mime] ?? "bin";
}

/**
 * Uploads billboard photos to Supabase Storage.
 * Path: billboard-media/{billboardId}/photos/{uuid}-{sanitized-filename}
 * Returns the public URL of the uploaded file.
 */
export async function uploadBillboardPhoto(
  token: string,
  billboardId: string,
  file: File,
): Promise<{ url: string; path: string }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new StorageValidationError(
      `Invalid photo type "${file.type}". Accepted: JPEG, PNG, WebP.`,
    );
  }
  assertWithinFileSizeLimit(file);

  const ext = extFromMime(file.type);
  const filename = sanitizeFilename(file.name.replace(/\.[^.]+$/, ""));
  const path = `${billboardId}/photos/${crypto.randomUUID()}-${filename}.${ext}`;

  const sb = createAuthedClient(token);
  const { error } = await sb.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (error) {
    throw new StorageError(`Photo upload failed: ${error.message}`);
  }

  const {
    data: { publicUrl },
  } = sb.storage.from(BUCKET).getPublicUrl(path);

  return { url: publicUrl, path };
}

/**
 * Uploads a verification document to Supabase Storage.
 * Path: billboard-media/{ownerId}/docs/{docType}-{uuid}-{sanitized-filename}
 * Returns the public URL of the uploaded file.
 */
export async function uploadVerificationDoc(
  token: string,
  ownerId: string,
  docType: string,
  file: File,
): Promise<{ url: string; path: string }> {
  if (!ALLOWED_DOC_TYPES.has(file.type)) {
    throw new StorageValidationError(
      `Invalid document type "${file.type}". Accepted: PDF, JPEG, PNG.`,
    );
  }
  assertWithinFileSizeLimit(file);

  const ext = extFromMime(file.type);
  const filename = sanitizeFilename(file.name.replace(/\.[^.]+$/, ""));
  const path = `${ownerId}/docs/${docType}-${crypto.randomUUID()}-${filename}.${ext}`;

  const sb = createAuthedClient(token);
  const { error } = await sb.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (error) {
    throw new StorageError(`Document upload failed: ${error.message}`);
  }

  const {
    data: { publicUrl },
  } = sb.storage.from(BUCKET).getPublicUrl(path);

  return { url: publicUrl, path };
}

/**
 * Best-effort cleanup: deletes files from storage.
 * Used when a DB transaction fails after files were already uploaded.
 */
export async function deleteStorageFiles(
  token: string,
  paths: string[],
): Promise<void> {
  if (paths.length === 0) return;
  const sb = createAuthedClient(token);
  const { error } = await sb.storage.from(BUCKET).remove(paths);
  if (error) {
    console.error("[Storage Cleanup] Failed to delete files:", error.message);
  }
}
