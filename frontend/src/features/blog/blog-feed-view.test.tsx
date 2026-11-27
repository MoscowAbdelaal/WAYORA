import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlogFeedView } from './blog-feed-view';

const mockListPublishedPosts = vi.fn();
const mockGetCurrentUser = vi.fn();

vi.mock('../../lib/api/blog', () => ({
  listPublishedPosts: (...args: unknown[]) => mockListPublishedPosts(...args),
}));

vi.mock('../../lib/api/auth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

const samplePost = {
  id: 'post-1',
  title: 'Sunrise over Luxor Temples',
  body: 'An unforgettable morning balloon flight over the Valley of the Kings.',
  excerpt: 'An unforgettable morning balloon flight over the Valley of the Kings.',
  tags: ['luxor', 'egypt'],
  status: 'Published' as const,
  authorId: 'author-1',
  authorName: 'Ritaj Traveler',
  images: [],
  createdAt: '2026-05-01T10:00:00.000Z',
  likeCount: 12,
  commentCount: 4,
  interactionScore: 16,
};

describe('BlogFeedView (M2-UI-06)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentUser.mockResolvedValue(null);
  });

  it('renders published posts, author links, tags, and pagination', async () => {
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost],
      total: 15,
      page: 1,
      limit: 10,
      totalPages: 2,
    });

    render(<BlogFeedView />);

    expect(await screen.findByText('Sunrise over Luxor Temples')).toBeInTheDocument();
    expect(screen.getByText('Ritaj Traveler')).toBeInTheDocument();
    expect(screen.getByText('#luxor')).toBeInTheDocument();
    expect(screen.getByText(/Browsing as a guest/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(mockListPublishedPosts).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, limit: 10 }),
      );
    });
  });

  it('supports search with interaction score display and tag filtering', async () => {
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    render(<BlogFeedView />);
    await screen.findByText('Sunrise over Luxor Temples');

    fireEvent.change(screen.getByLabelText('Search posts'), {
      target: { value: 'Luxor' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => {
      expect(mockListPublishedPosts).toHaveBeenCalledWith({
        page: 1,
        limit: 10,
        search: 'Luxor',
        tag: undefined,
      });
    });

    expect(await screen.findByText('Score: 16')).toBeInTheDocument();
  });

  it('shows error state and recovers on retry', async () => {
    mockListPublishedPosts
      .mockRejectedValueOnce({ statusCode: 500, message: 'Server unavailable' })
      .mockResolvedValueOnce({
        items: [samplePost],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });

    render(<BlogFeedView />);

    expect(await screen.findByText('Unable to load blog feed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Sunrise over Luxor Temples')).toBeInTheDocument();
  });
});
