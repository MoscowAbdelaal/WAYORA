import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditBlogPostView } from './edit-blog-post-view';

const mocks = vi.hoisted(() => ({ currentUser: vi.fn(), getMyPostForEdit: vi.fn() }));

vi.mock('../../lib/api/auth', () => ({ getCurrentUser: () => mocks.currentUser() }));
vi.mock('../../lib/api/blog', () => ({ getMyPostForEdit: (id: string) => mocks.getMyPostForEdit(id) }));
vi.mock('./blog-post-form', () => ({
  BlogPostForm: ({ initialPost }: { initialPost: { title: string; body: string; tags: string[]; status: string; images: { assetId: string }[] } }) => (
    <div>
      <input aria-label="Title" value={initialPost.title} readOnly />
      <textarea aria-label="Body" value={initialPost.body} readOnly />
      <output aria-label="Tags">{initialPost.tags.join(',')}</output>
      <output aria-label="Status">{initialPost.status}</output>
      <output aria-label="Images">{initialPost.images.map((image) => image.assetId).join(',')}</output>
    </div>
  ),
}));

describe('EditBlogPostView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentUser.mockResolvedValue({ id: 'writer-1', role: 'Registered User' });
    mocks.getMyPostForEdit.mockResolvedValue({
      id: 'draft-1',
      title: 'Saved draft',
      body: 'The full draft body is restored.',
      tags: ['cairo', 'food'],
      status: 'Draft',
      authorId: 'writer-1',
      images: [{ assetId: 'image-1', url: '/media/image-1.webp' }],
      createdAt: '2026-12-01T00:00:00.000Z',
      likeCount: 0,
      commentCount: 0,
    });
  });

  it('passes all saved draft fields to the editor', async () => {
    render(<EditBlogPostView postId="draft-1" />);

    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Saved draft');
    expect(screen.getByRole('textbox', { name: 'Body' })).toHaveValue('The full draft body is restored.');
    expect(screen.getByLabelText('Tags')).toHaveTextContent('cairo,food');
    expect(screen.getByLabelText('Status')).toHaveTextContent('Draft');
    expect(screen.getByLabelText('Images')).toHaveTextContent('image-1');
    expect(mocks.getMyPostForEdit).toHaveBeenCalledWith('draft-1');
  });
});
