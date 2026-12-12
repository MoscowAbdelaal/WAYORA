import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlogPostDetailView } from './blog-post-detail-view';

const mockPush = vi.fn();
const mockGetPublishedPost = vi.fn();
const mockGetCurrentUser = vi.fn();
const mockLikePost = vi.fn();
const mockUnlikePost = vi.fn();
const mockCreatePostComment = vi.fn();
const mockUpdateComment = vi.fn();
const mockDeleteComment = vi.fn();
const mockSubmitContentReport = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('../../lib/api/auth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

vi.mock('../../lib/api/blog', () => ({
  getPublishedPost: (...args: unknown[]) => mockGetPublishedPost(...args),
  likePost: (...args: unknown[]) => mockLikePost(...args),
  unlikePost: (...args: unknown[]) => mockUnlikePost(...args),
  deleteBlogPost: vi.fn(),
  createPostComment: (...args: unknown[]) => mockCreatePostComment(...args),
  updateComment: (...args: unknown[]) => mockUpdateComment(...args),
  deleteComment: (...args: unknown[]) => mockDeleteComment(...args),
}));

vi.mock('../../lib/api/reports', () => ({
  submitContentReport: (...args: unknown[]) => mockSubmitContentReport(...args),
}));

const sampleDetail = {
  id: 'post-1',
  title: 'Aswan Travel Guide',
  body: 'Detailed guide to Elephantine Island and Philae Temple.',
  tags: ['aswan'],
  status: 'Published' as const,
  authorId: 'author-1',
  authorName: 'Nadia',
  images: [],
  createdAt: '2026-05-02T10:00:00.000Z',
  likeCount: 3,
  commentCount: 1,
  comments: [
    {
      id: 'comment-1',
      postId: 'post-1',
      authorId: 'user-2',
      content: 'Great tips for Aswan!',
      createdAt: '2026-05-02T12:00:00.000Z',
    },
  ],
};

describe('BlogPostDetailView (likes, comments, reporting, visibility)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows unavailable state when post is 404 (draft, deleted, or hidden)', async () => {
    mockGetPublishedPost.mockRejectedValue({
      statusCode: 404,
      message: 'Published post not found',
    });
    mockGetCurrentUser.mockResolvedValue(null);

    render(<BlogPostDetailView postId="missing-post" />);

    expect(await screen.findByText('Post unavailable')).toBeInTheDocument();
  });

  it('shows a linked itinerary summary only when the published post exposes a Public itinerary', async () => {
    mockGetPublishedPost.mockResolvedValue({
      ...sampleDetail,
      itineraryId: 'trip-1',
      itinerary: {
        id: 'trip-1', title: 'Cairo Week', countries: ['EG'],
        startDate: '2026-12-20T00:00:00.000Z', numberOfDays: 4, visibility: 'Public',
      },
    });
    mockGetCurrentUser.mockResolvedValue(null);

    render(<BlogPostDetailView postId="post-1" />);

    expect(await screen.findByText('Attached Public Itinerary')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cairo Week' })).toBeInTheDocument();
    expect(screen.getByText(/4 days/)).toBeInTheDocument();
  });

  it('supports optimistic like with rollback on failure', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue({
      id: 'user-2',
      role: 'Registered User',
    });
    mockLikePost.mockRejectedValueOnce({
      statusCode: 500,
      message: 'Like failed',
    });

    render(<BlogPostDetailView postId="post-1" />);
    const likeButton = await screen.findByRole('button', { name: 'Like (3)' });

    fireEvent.click(likeButton);

    expect(await screen.findByText('Like action unavailable')).toBeInTheDocument();
    // Rolled back to original count
    expect(screen.getByRole('button', { name: 'Like (3)' })).toBeInTheDocument();
  });

  it('shows deactivated commenters as Deleted user without a dead profile link', async () => {
    mockGetPublishedPost.mockResolvedValue({
      ...sampleDetail,
      comments: [{ ...sampleDetail.comments[0], authorName: 'Deleted user' }],
    });
    mockGetCurrentUser.mockResolvedValue(null);

    render(<BlogPostDetailView postId="post-1" />);

    expect(await screen.findByText('Deleted user')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Deleted user' })).not.toBeInTheDocument();
  });

  it('paginates conversations with more than ten comments', async () => {
    mockGetPublishedPost.mockResolvedValue({
      ...sampleDetail,
      comments: Array.from({ length: 11 }, (_, index) => ({
        id: `comment-${index + 1}`,
        postId: 'post-1',
        authorId: `user-${index + 1}`,
        authorName: `Traveler ${index + 1}`,
        content: `Comment ${index + 1}`,
        createdAt: `2026-05-${String(index + 2).padStart(2, '0')}T12:00:00.000Z`,
      })),
    });
    mockGetCurrentUser.mockResolvedValue(null);

    render(<BlogPostDetailView postId="post-1" />);

    expect(await screen.findByText('Comment 1')).toBeInTheDocument();
    expect(screen.queryByText('Comment 11')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Comment 11')).toBeInTheDocument();
    expect(screen.queryByText('Comment 1')).not.toBeInTheDocument();
  });

  it.each(['Hotel Moderator', 'Airline Moderator', 'Administrator'])(
    'shows read-only comment messaging to a signed-in %s without a guest sign-in prompt',
    async (role) => {
      mockGetPublishedPost.mockResolvedValue(sampleDetail);
      mockGetCurrentUser.mockResolvedValue({
        id: 'staff-1',
        name: 'Staff Member',
        email: 'staff@example.com',
        role,
      });

      render(<BlogPostDetailView postId="post-1" />);

      expect(
        await screen.findByText('Comments are for registered users'),
      ).toBeInTheDocument();
      expect(screen.queryByText('Sign in to join the conversation')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Sign in and return to this post' })).not.toBeInTheDocument();
      expect(screen.getByText(/You can read this conversation/i)).toBeInTheDocument();
    },
  );

  it('keeps the sign-in prompt and return link for guests', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue(null);

    render(<BlogPostDetailView postId="post-1" />);

    expect(
      await screen.findByText('Sign in to join the conversation'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Sign in and return to this post' }),
    ).toHaveAttribute('href', '/login?next=%2Fblog%2Fpost-1%23comments-heading');
  });

  it('allows registered user to report a post and handles 409 duplicate cleanly', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue({
      id: 'user-2',
      role: 'Registered User',
    });
    mockSubmitContentReport.mockRejectedValueOnce({
      statusCode: 409,
      message: 'You have already reported this content',
    });

    render(<BlogPostDetailView postId="post-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report post' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    expect(await screen.findByText('Already reported')).toBeInTheDocument();
    expect(mockSubmitContentReport).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: 'post',
        contentId: 'post-1',
      }),
    );
  });

  it('associates backend report validation with the reason details field', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue({ id: 'user-2', role: 'Registered User' });
    mockSubmitContentReport.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'reason', messages: ['Add more detail to this reason.'] }],
    });

    render(<BlogPostDetailView postId="post-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report post' }));
    const details = screen.getByLabelText(/Additional details/);
    fireEvent.change(details, { target: { value: 'This post contains inaccurate information.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    expect(await screen.findByText('Add more detail to this reason.')).toBeInTheDocument();
    expect(details).toHaveAttribute('aria-invalid', 'true');
  });

  it('associates backend comment validation with the comment field', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue({ id: 'user-2', role: 'Registered User' });
    mockCreatePostComment.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'content', messages: ['Comment is too long.'] }],
    });

    render(<BlogPostDetailView postId="post-1" />);
    const comment = await screen.findByLabelText('Add a comment');
    fireEvent.change(comment, { target: { value: 'A useful travel tip.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByText('Comment is too long.')).toBeInTheDocument();
    expect(comment).toHaveAttribute('aria-invalid', 'true');
    expect(comment).toHaveAttribute('aria-describedby', 'new-comment-error');
  });

  it('allows comment owner to edit and delete own comment with confirmation', async () => {
    mockGetPublishedPost.mockResolvedValue(sampleDetail);
    mockGetCurrentUser.mockResolvedValue({
      id: 'user-2',
      role: 'Registered User',
    });
    mockUpdateComment.mockResolvedValue({
      ...sampleDetail.comments[0],
      content: 'Updated Aswan tips!',
      updatedAt: '2026-05-03T12:00:00.000Z',
    });
    mockDeleteComment.mockResolvedValue(undefined);

    render(<BlogPostDetailView postId="post-1" />);
    expect(await screen.findByText('Great tips for Aswan!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Edit comment'), {
      target: { value: 'Updated Aswan tips!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.queryByLabelText('Edit comment')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Updated Aswan tips!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Updated Aswan tips!')).not.toBeInTheDocument();
    });
  });
});
