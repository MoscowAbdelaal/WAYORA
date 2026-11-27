import { describe, expect, it } from 'vitest';
import {
  extractApiErrorMessage,
  formatBlogDate,
  MAX_BLOG_IMAGE_BYTES,
  validateImageFiles,
  validateNewTag,
} from './blog-format';

describe('blog-format utilities', () => {
  it('normalizes tags to lowercase and rejects duplicates or > 5 tags', () => {
    expect(validateNewTag('  Cairo ', [])).toEqual({
      valid: true,
      normalized: 'cairo',
    });
    expect(validateNewTag('CAIRO', ['cairo'])).toEqual({
      valid: false,
      error: 'Tag "cairo" is already added.',
    });
    expect(validateNewTag('   ', [])).toEqual({
      valid: false,
      error: 'Tag cannot be empty.',
    });
    expect(validateNewTag('a'.repeat(31), [])).toEqual({
      valid: false,
      error: 'Tags must be at most 30 characters.',
    });
    expect(validateNewTag('six', ['a', 'b', 'c', 'd', 'e'])).toEqual({
      valid: false,
      error: 'You can add up to 5 tags per post.',
    });
  });

  it('validates JPG/PNG image types, 5 MB limit, and 5-image cap', () => {
    const validJpg = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
    const badGif = new File(['abc'], 'anim.gif', { type: 'image/gif' });
    const hugePng = new File([new Uint8Array(MAX_BLOG_IMAGE_BYTES + 1)], 'huge.png', {
      type: 'image/png',
    });

    expect(validateImageFiles([validJpg], 0)).toEqual({ valid: true });
    expect(validateImageFiles([badGif], 0)).toEqual({
      valid: false,
      error: '"anim.gif" must be a JPG or PNG image.',
    });
    expect(validateImageFiles([hugePng], 0)).toEqual({
      valid: false,
      error: '"huge.png" exceeds the 5 MB per-image size limit.',
    });
    expect(validateImageFiles([validJpg, validJpg], 4)).toEqual({
      valid: false,
      error: 'A post can have at most 5 images total.',
    });
  });

  it('formats valid dates and handles invalid dates gracefully', () => {
    expect(formatBlogDate('2026-05-01T12:00:00.000Z')).toContain('2026');
    expect(formatBlogDate('not-a-date')).toBe('Date unavailable');
    expect(formatBlogDate(null)).toBe('Date unavailable');
  });

  it('extracts string or array API error messages', () => {
    expect(extractApiErrorMessage({ message: 'Duplicate report' })).toBe(
      'Duplicate report',
    );
    expect(
      extractApiErrorMessage({ message: ['Title required', 'Body required'] }),
    ).toBe('Title required. Body required');
    expect(extractApiErrorMessage(null, 'Fallback')).toBe('Fallback');
  });
});
