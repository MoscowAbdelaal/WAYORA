import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TagPostsView } from './tag-posts-view';

const mockListPostsByTag = vi.fn();

vi.mock('../../lib/api/blog', () => ({
  listPostsByTag: (...args: unknown[]) => mockListPostsByTag(...args),
}));

const taggedPost = {
  id: 'post-1',
  title: 'Sunrise over Luxor Temples',
  body: 'A morning over the Valley of the Kings.',
  excerpt: 'A morning over the Valley of the Kings.',
  tags: ['luxor'],
  status: 'Published' as const,
  authorId: 'author-1',
  authorName: 'Ritaj Traveler',
  images: [],
  createdAt: '2026-05-01T10:00:00.000Z',
  likeCount: 12,
  commentCount: 4,
};

describe('TagPostsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads tag-specific posts from the route and keeps tag links on the dedicated page', async () => {
    mockListPostsByTag.mockResolvedValue({
      items: [taggedPost],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    render(<TagPostsView tag="luxor" />);

    expect(await screen.findByText('Sunrise over Luxor Temples')).toBeInTheDocument();
    expect(mockListPostsByTag).toHaveBeenCalledWith('luxor', {
      page: 1,
      limit: 10,
    });
    expect(screen.getByRole('heading', { name: 'Posts tagged #luxor' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '#luxor' })).toHaveAttribute(
      'href',
      '/blog/tags/luxor',
    );
  });
});
