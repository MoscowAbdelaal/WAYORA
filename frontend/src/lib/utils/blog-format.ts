import type { ApiError } from '../../types/api';

export const MAX_BLOG_TITLE_LENGTH = 160;
export const MAX_BLOG_TAGS = 5;
export const MAX_BLOG_TAG_LENGTH = 30;
export const MAX_BLOG_IMAGES = 5;
export const MAX_BLOG_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_COMMENT_LENGTH = 500;
export const MAX_REPORT_REASON_LENGTH = 1000;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;

export const REPORT_REASON_PRESETS = [
  'Spam or misleading promotion',
  'Harassment, hate speech, or abuse',
  'Inappropriate or explicit content',
  'False or plagiarized travel information',
  'Other policy violation',
] as const;

export function formatBlogDate(value?: string | Date | null): string {
  if (!value) return 'Date unavailable';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function normalizeTagInput(raw: string): string {
  return raw.trim().toLocaleLowerCase('en');
}

export function validateNewTag(
  raw: string,
  existingTags: string[],
): { valid: true; normalized: string } | { valid: false; error: string } {
  const normalized = normalizeTagInput(raw);
  if (!normalized) {
    return { valid: false, error: 'Tag cannot be empty.' };
  }
  if (normalized.length > MAX_BLOG_TAG_LENGTH) {
    return {
      valid: false,
      error: `Tags must be at most ${MAX_BLOG_TAG_LENGTH} characters.`,
    };
  }
  if (existingTags.length >= MAX_BLOG_TAGS) {
    return {
      valid: false,
      error: `You can add up to ${MAX_BLOG_TAGS} tags per post.`,
    };
  }
  if (existingTags.includes(normalized)) {
    return { valid: false, error: `Tag "${normalized}" is already added.` };
  }
  return { valid: true, normalized };
}

export function validateImageFiles(
  files: File[],
  existingCount: number,
): { valid: true } | { valid: false; error: string } {
  if (existingCount + files.length > MAX_BLOG_IMAGES) {
    return {
      valid: false,
      error: `A post can have at most ${MAX_BLOG_IMAGES} images total.`,
    };
  }
  for (const file of files) {
    if (
      !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)
    ) {
      return {
        valid: false,
        error: `"${file.name}" must be a JPG or PNG image.`,
      };
    }
    if (file.size > MAX_BLOG_IMAGE_BYTES) {
      return {
        valid: false,
        error: `"${file.name}" exceeds the 5 MB per-image size limit.`,
      };
    }
  }
  return { valid: true };
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!error || typeof error !== 'object') return fallback;
  const apiError = error as Partial<ApiError>;
  if (Array.isArray(apiError.message) && apiError.message.length > 0) {
    return apiError.message.join('. ');
  }
  if (typeof apiError.message === 'string' && apiError.message.trim()) {
    return apiError.message;
  }
  return fallback;
}

export function getApiErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  return (error as Partial<ApiError>).statusCode;
}
