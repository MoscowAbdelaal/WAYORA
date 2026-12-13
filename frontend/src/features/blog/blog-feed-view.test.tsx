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
    window.history.replaceState(null, '', '/blog');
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
    expect(screen.getByRole('link', { name: '#luxor' })).toHaveAttribute(
      'href',
      '/blog/tags/luxor',
    );
    expect(await screen.findByText(/Browsing as a guest/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to write a post' })).toHaveAttribute(
      'href',
      '/login?next=%2Fblog%2Fnew',
    );
    expect(screen.queryByRole('link', { name: 'My posts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Write a post' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(mockListPublishedPosts).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, limit: 10 }),
      );
    });
  });

  it('restores the selected page from the route query after refresh', async () => {
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost],
      total: 15,
      page: 2,
      limit: 10,
      totalPages: 2,
    });

    render(<BlogFeedView initialPage={2} />);

    expect(await screen.findByText('Sunrise over Luxor Temples')).toBeInTheDocument();
    expect(
      await screen.findByRole('navigation', { name: 'Pagination for posts' }),
    ).toHaveTextContent('Page 2 of 2');
    expect(mockListPublishedPosts).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, limit: 10 }),
    );
  });

  it('writes page changes to the URL without discarding other query parameters', async () => {
    window.history.replaceState(null, '', '/blog?campaign=summer');
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost],
      total: 15,
      page: 1,
      limit: 10,
      totalPages: 2,
    });

    render(<BlogFeedView initialTag="egypt" />);
    expect(await screen.findByText('Sunrise over Luxor Temples')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => {
      expect(window.location.search).toBe('?campaign=summer&page=2');
      expect(mockListPublishedPosts).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, limit: 10, tag: 'egypt' }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    await waitFor(() => {
      expect(window.location.search).toBe('?campaign=summer');
      expect(mockListPublishedPosts).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, limit: 10 }),
      );
    });
  });

  it('renders posts in the server-provided default order without a sort-direction control', async () => {
    const olderPost = {
      ...samplePost,
      id: 'post-older',
      title: 'Older travel story',
      createdAt: '2026-04-30T10:00:00.000Z',
    };
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost, olderPost],
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    render(<BlogFeedView />);

    const newer = await screen.findByRole('link', { name: samplePost.title });
    const older = screen.getByRole('link', { name: olderPost.title });
    expect(newer.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /sort/i })).not.toBeInTheDocument();
  });

  it.each(['Hotel Moderator', 'Airline Moderator', 'Administrator'])(
    'shows accurate read-only messaging for a signed-in %s',
    async (role) => {
      mockListPublishedPosts.mockResolvedValue({
        items: [samplePost],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      mockGetCurrentUser.mockResolvedValue({
        id: 'staff-1',
        name: 'Staff Member',
        email: 'staff@example.com',
        role,
      });

      render(<BlogFeedView />);

      expect(
        await screen.findByText('Browsing with read-only access'),
      ).toBeInTheDocument();
      expect(
        screen.queryByText('Browsing as a guest'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/Publishing, liking, commenting, and reporting are available to registered users/i),
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'My posts' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Write a post' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Sign in to write a post' })).not.toBeInTheDocument();
    },
  );

  it('does not show guest messaging to a registered user', async () => {
    mockListPublishedPosts.mockResolvedValue({
      items: [samplePost],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    mockGetCurrentUser.mockResolvedValue({
      id: 'traveler-1',
      name: 'Traveler',
      email: 'traveler@example.com',
      role: 'Registered User',
    });

    render(<BlogFeedView />);
    await screen.findByText('Sunrise over Luxor Temples');

    expect(screen.queryByText('Browsing as a guest')).not.toBeInTheDocument();
    expect(screen.queryByText('Browsing with read-only access')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My posts' })).toHaveAttribute(
      'href',
      '/blog/mine',
    );
    expect(screen.getByRole('link', { name: 'Write a post' })).toHaveAttribute(
      'href',
      '/blog/new',
    );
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

  it('places filter actions on a separate full-width row beneath fields with helper text', async () => {
    mockListPublishedPosts.mockResolvedValue({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    render(<BlogFeedView />);
    const applyButton = await screen.findByRole('button', { name: 'Apply' });
    expect(applyButton.parentElement).toHaveClass('md:col-span-2', 'justify-end');
    expect(applyButton.parentElement).not.toHaveClass('md:pb-5');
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
