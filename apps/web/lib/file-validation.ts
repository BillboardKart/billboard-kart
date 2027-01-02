// lib/file-validation.ts
// Single source of truth for client-side file-size validation.
// Every upload flow (owner wizard photos/documents, advertiser artwork,
// admin edit drawer) must use these helpers instead of local limits.

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FILE_SIZE_MB = MAX_FILE_SIZE_BYTES / (1024 * 1024); // 5

export const FILE_SIZE_ERROR_MESSAGE =
  "File size exceeds the 5 MB limit. Please upload a smaller file.";

/** Returns the shared error message when `file` exceeds the limit, else null. */
export function getFileSizeError(
  file: { size: number } | null | undefined,
): string | null {
  if (!file) return null;
  return file.size > MAX_FILE_SIZE_BYTES ? FILE_SIZE_ERROR_MESSAGE : null;
}

/** True when the file is within the limit (exactly 5 MB is allowed). */
export function isWithinFileSizeLimit(file: { size: number }): boolean {
  return file.size <= MAX_FILE_SIZE_BYTES;
}
