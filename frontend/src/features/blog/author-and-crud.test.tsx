import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorProfileView } from './author-profile-view';
import { BlogPostForm } from './blog-post-form';
import { MyPostsView } from './my-posts-view';

const mockPush = vi.fn();
const mockGetAuthorProfile = vi.fn();
const mockListMyPosts = vi.fn();
const mockDeleteBlogPost = vi.fn();
const mockCreateBlogPost = vi.fn();
const mockUpdateBlogPost = vi.fn();
const mockAttachPostItinerary = vi.fn();
const mockRemovePostImage = vi.fn();
const mockListOwnedItineraries = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('../../lib/api/blog', () => ({
  getAuthorProfile: (...args: unknown[]) => mockGetAuthorProfile(...args),
  listMyPosts: (...args: unknown[]) => mockListMyPosts(...args),
  deleteBlogPost: (...args: unknown[]) => mockDeleteBlogPost(...args),
  createBlogPost: (...args: unknown[]) => mockCreateBlogPost(...args),
  updateBlogPost: (...args: unknown[]) => mockUpdateBlogPost(...args),
  attachPostImages: vi.fn(),
  removePostImage: (...args: unknown[]) => mockRemovePostImage(...args),
  attachPostItinerary: (...args: unknown[]) => mockAttachPostItinerary(...args),
  listOwnedItinerariesForAttachment: () => mockListOwnedItineraries(),
}));

describe('AuthorProfileView, MyPostsView, and BlogPostForm (M2-UI-06)', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open'); } });
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mockListOwnedItineraries.mockResolvedValue(null);
    mockUpdateBlogPost.mockResolvedValue(undefined);
    mockAttachPostItinerary.mockResolvedValue(undefined);
  });

  it('renders public author profile with published posts and public itineraries only', async () => {
    mockGetAuthorProfile.mockResolvedValue({
      author: {
        id: 'author-1',
        name: 'Ritaj Traveler',
        joinedAt: '2026-01-15T10:00:00.000Z',
      },
      posts: {
        items: [
          {
            id: 'post-1',
            title: 'Red Sea Diving',
            body: 'Clear waters in Dahab.',
            tags: ['dahab'],
            status: 'Published',
            authorId: 'author-1',
            authorName: 'Ritaj Traveler',
            images: [],
            createdAt: '2026-05-01T10:00:00.000Z',
            likeCount: 5,
            commentCount: 2,
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      },
      itineraries: {
        items: [
          {
            id: 'itin-1',
            title: '7 Days in Sinai',
            countries: ['EG'],
            startDate: '2026-06-01T00:00:00.000Z',
            numberOfDays: 7,
            visibility: 'Public',
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      },
    });

    render(<AuthorProfileView authorId="author-1" />);

    expect(
      await screen.findByRole('heading', { name: 'Ritaj Traveler', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Red Sea Diving')).toBeInTheDocument();
    expect(screen.getByText('7 Days in Sinai')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /7 Days in Sinai/ }).querySelector('a')).toHaveAttribute(
      'href',
      '/itineraries/explore/itin-1',
    );
    expect(screen.getByRole('link', { name: 'View public itinerary: 7 Days in Sinai' })).toHaveAttribute(
      'href',
      '/itineraries/explore/itin-1',
    );
    expect(screen.getByText('Public')).toBeInTheDocument();
  });

  it('handles author 404 gracefully', async () => {
    mockGetAuthorProfile.mockRejectedValue({ statusCode: 404 });

    render(<AuthorProfileView authorId="bad-id" />);

    expect(
      await screen.findByText('Author profile unavailable'),
    ).toBeInTheDocument();
  });

  it('distinguishes drafts from published posts in MyPostsView and requires confirmation to delete', async () => {
    mockListMyPosts.mockResolvedValue({
      items: [
        {
          id: 'draft-1',
          title: 'Unfinished Draft',
          status: 'Draft',
          createdAt: '2026-05-01T10:00:00.000Z',
          likeCount: 0,
          commentCount: 0,
        },
        {
          id: 'pub-1',
          title: 'Published Story',
          status: 'Published',
          createdAt: '2026-05-02T10:00:00.000Z',
          likeCount: 4,
          commentCount: 1,
        },
      ],
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    mockDeleteBlogPost.mockResolvedValue(undefined);

    render(<MyPostsView />);

    expect(await screen.findByText('Unfinished Draft')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write a new post' })).toHaveClass('min-h-11');
    expect(screen.getByText(/Private draft \(not publicly visible\)/i)).toBeInTheDocument();
    // Only Published post gets a "View public post" link
    expect(screen.getAllByRole('link', { name: 'View public post' })).toHaveLength(1);

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    fireEvent.click(deleteButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => {
      expect(mockDeleteBlogPost).toHaveBeenCalledWith('draft-1');
    });
  });

  it('shows the empty state when the author has no posts', async () => {
    mockListMyPosts.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 0,
    });

    render(<MyPostsView />);

    expect(
      await screen.findByText("You haven't written any posts yet"),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write a new post' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /pagination/i })).not.toBeInTheDocument();
  });

  it('validates empty fields and protects unsaved changes in BlogPostForm', async () => {
    mockCreateBlogPost.mockResolvedValue({
      id: 'new-1',
      status: 'Draft',
    });

    render(<BlogPostForm mode="create" />);

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Title is required.')).toBeInTheDocument();
    expect(screen.getByText('Post body cannot be empty.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'My New Draft' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
  });

  it('includes the selected owned itinerary when creating a blog post', async () => {
    mockListOwnedItineraries.mockResolvedValue([
      { id: 'trip-1', title: 'Cairo Week', visibility: 'Public', numberOfDays: 4 },
    ]);
    mockCreateBlogPost.mockResolvedValue({ id: 'post-new', status: 'Draft' });
    render(<BlogPostForm mode="create" />);

    fireEvent.focus(await screen.findByRole('combobox', { name: 'Attach an itinerary (optional)' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Cairo Week (Public)' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'A week in Cairo' } });
    fireEvent.change(screen.getByLabelText('Story body'), { target: { value: 'Our saved trip plan.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(mockCreateBlogPost).toHaveBeenCalledWith({
      title: 'A week in Cairo',
      body: 'Our saved trip plan.',
      status: 'Draft',
      tags: [],
      itineraryId: 'trip-1',
    }, []));
  });

  it('attaches a selected owned itinerary to an existing post', async () => {
    const post = {
      id: 'post-1', title: 'Cairo notes', body: 'Story body', tags: [], status: 'Draft' as const,
      authorId: 'writer-1', images: [], createdAt: '2026-12-01T00:00:00.000Z', likeCount: 0, commentCount: 0,
    };
    mockListOwnedItineraries.mockResolvedValue([
      { id: 'trip-1', title: 'Cairo Week', visibility: 'Private', numberOfDays: 4 },
    ]);
    render(<BlogPostForm mode="edit" initialPost={post} />);

    fireEvent.focus(await screen.findByRole('combobox', { name: 'Attach an itinerary (optional)' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Cairo Week (Private)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Attach now' }));

    await waitFor(() => expect(mockAttachPostItinerary).toHaveBeenCalledWith('post-1', 'trip-1'));
    expect(await screen.findByText('Itinerary reference attached to post.')).toBeInTheDocument();
  });

  it('requires confirmation before removing an attached blog image', async () => {
    const post = {
      id: 'post-1', title: 'Draft', body: 'Story body', tags: [], status: 'Draft' as const,
      authorId: 'writer-1', images: [{ assetId: 'image-1', url: '/media/image-1.webp' }],
      createdAt: '2026-12-01T00:00:00.000Z', likeCount: 0, commentCount: 0,
    };
    mockRemovePostImage.mockResolvedValue({ images: [] });
    render(<BlogPostForm mode="edit" initialPost={post} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove image' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(mockRemovePostImage).not.toHaveBeenCalled();
  });

  it('removes an attached blog image only after confirmation', async () => {
    const post = {
      id: 'post-1', title: 'Draft', body: 'Story body', tags: [], status: 'Draft' as const,
      authorId: 'writer-1', images: [{ assetId: 'image-1', url: '/media/image-1.webp' }],
      createdAt: '2026-12-01T00:00:00.000Z', likeCount: 0, commentCount: 0,
    };
    mockRemovePostImage.mockResolvedValue({ images: [] });
    render(<BlogPostForm mode="edit" initialPost={post} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove image' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove image' }));
    await waitFor(() => expect(mockRemovePostImage).toHaveBeenCalledWith('post-1', 'image-1'));
  });

  it('maps server post validation failures to the title and body fields', async () => {
    mockCreateBlogPost.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [
        { field: 'title', messages: ['Title is too long.'] },
        { field: 'body', messages: ['Story body is too long.'] },
      ],
    });

    render(<BlogPostForm mode="create" />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Test post' } });
    fireEvent.change(screen.getByLabelText('Story body'), { target: { value: 'A travel story.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('Title is too long.')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Story body')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Validation failed')).not.toBeInTheDocument();
  });
});
