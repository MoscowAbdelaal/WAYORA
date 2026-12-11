import type {
  AuthorProfile,
  BlogComment,
  BlogPost,
  BlogPostDetail,
  BlogPostLikeResult,
  BlogPostStatus,
  BlogPostSummary,
  OwnedItineraryOption,
  PaginatedList,
} from '../../types/blog';
import { apiClient } from './client';

export interface ListPublishedPostsParams {
  page?: number;
  limit?: number;
  tag?: string;
  search?: string;
}

export interface CreateBlogPostInput {
  title: string;
  body: string;
  status?: BlogPostStatus;
  tags?: string[];
  itineraryId?: string;
}

export interface UpdateBlogPostInput {
  title?: string;
  body?: string;
  tags?: string[];
  itineraryId?: string;
}

export interface AuthorProfileParams {
  page?: number;
  limit?: number;
  postsPage?: number;
  postsLimit?: number;
  itinerariesPage?: number;
  itinerariesLimit?: number;
}

export function listPublishedPosts(
  params: ListPublishedPostsParams = {},
): Promise<PaginatedList<BlogPost>> {
  const search = params.search?.trim();
  const tag = params.tag?.trim();
  const endpoint = search ? '/posts/search' : '/posts';
  return apiClient.get<PaginatedList<BlogPost>>(endpoint, {
    page: params.page ?? 1,
    limit: params.limit ?? 10,
    ...(tag ? { tag } : {}),
    ...(search ? { search } : {}),
  });
}

export function listPostsByTag(
  tag: string,
  params: { page?: number; limit?: number } = {},
): Promise<PaginatedList<BlogPost>> {
  return apiClient.get<PaginatedList<BlogPost>>(
    `/tags/${encodeURIComponent(tag.trim())}/posts`,
    {
      page: params.page ?? 1,
      limit: params.limit ?? 10,
    },
  );
}

export function getPublishedPost(id: string): Promise<BlogPostDetail> {
  return apiClient.get<BlogPostDetail>(`/posts/${encodeURIComponent(id)}`);
}

export function listMyPosts(
  params: { page?: number; limit?: number } = {},
): Promise<PaginatedList<BlogPostSummary>> {
  return apiClient.get<PaginatedList<BlogPostSummary>>('/posts/mine', {
    page: params.page ?? 1,
    limit: params.limit ?? 10,
  });
}

export function getMyPostForEdit(id: string): Promise<BlogPost> {
  return apiClient.get<BlogPost>(`/posts/mine/${encodeURIComponent(id)}`);
}

export function createBlogPost(
  input: CreateBlogPostInput,
  files: File[] = [],
): Promise<BlogPost> {
  if (files.length > 0) {
    const formData = new FormData();
    formData.append('title', input.title.trim());
    formData.append('body', input.body.trim());
    if (input.status) {
      formData.append('status', input.status);
    }
    if (input.tags && input.tags.length > 0) {
      formData.append('tags', JSON.stringify(input.tags));
    }
    if (input.itineraryId) {
      formData.append('itineraryId', input.itineraryId);
    }
    for (const file of files) {
      formData.append('files', file);
    }
    return apiClient.postFormData<BlogPost>('/posts', formData);
  }

  return apiClient.post<BlogPost>('/posts', {
    title: input.title.trim(),
    body: input.body.trim(),
    status: input.status ?? 'Draft',
    ...(input.tags ? { tags: input.tags } : {}),
    ...(input.itineraryId ? { itineraryId: input.itineraryId } : {}),
  });
}

export function updateBlogPost(
  id: string,
  input: UpdateBlogPostInput,
): Promise<BlogPost> {
  const payload: Record<string, unknown> = {};
  if (input.title !== undefined) payload.title = input.title.trim();
  if (input.body !== undefined) payload.body = input.body.trim();
  if (input.tags !== undefined) payload.tags = input.tags;
  if (input.itineraryId !== undefined) payload.itineraryId = input.itineraryId;
  return apiClient.patch<BlogPost>(`/posts/${encodeURIComponent(id)}`, payload);
}

export function deleteBlogPost(id: string): Promise<void> {
  return apiClient.delete<void>(`/posts/${encodeURIComponent(id)}`);
}

export function attachPostImages(postId: string, files: File[]): Promise<BlogPost> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  return apiClient.postFormData<BlogPost>(
    `/posts/${encodeURIComponent(postId)}/images`,
    formData,
  );
}

export function removePostImage(postId: string, imageId: string): Promise<BlogPost> {
  return apiClient.delete<BlogPost>(
    `/posts/${encodeURIComponent(postId)}/images/${encodeURIComponent(imageId)}`,
  );
}

export function attachPostItinerary(
  postId: string,
  itineraryId: string,
): Promise<BlogPost> {
  return apiClient.patch<BlogPost>(
    `/posts/${encodeURIComponent(postId)}/itinerary`,
    { itineraryId },
  );
}

export function listPostComments(postId: string): Promise<BlogComment[]> {
  return apiClient.get<BlogComment[]>(
    `/posts/${encodeURIComponent(postId)}/comments`,
  );
}

export function createPostComment(
  postId: string,
  content: string,
): Promise<BlogComment> {
  return apiClient.post<BlogComment>(
    `/posts/${encodeURIComponent(postId)}/comments`,
    { content: content.trim() },
  );
}

export function updateComment(
  commentId: string,
  content: string,
): Promise<BlogComment> {
  return apiClient.patch<BlogComment>(
    `/comments/${encodeURIComponent(commentId)}`,
    { content: content.trim() },
  );
}

export function deleteComment(commentId: string): Promise<void> {
  return apiClient.delete<void>(`/comments/${encodeURIComponent(commentId)}`);
}

export function likePost(postId: string): Promise<BlogPostLikeResult> {
  return apiClient.post<BlogPostLikeResult>(
    `/posts/${encodeURIComponent(postId)}/like`,
  );
}

export function unlikePost(postId: string): Promise<BlogPostLikeResult> {
  return apiClient.delete<BlogPostLikeResult>(
    `/posts/${encodeURIComponent(postId)}/like`,
  );
}

export function getAuthorProfile(
  authorId: string,
  params: AuthorProfileParams = {},
): Promise<AuthorProfile> {
  return apiClient.get<AuthorProfile>(
    `/authors/${encodeURIComponent(authorId)}`,
    {
      page: params.page,
      limit: params.limit,
      postsPage: params.postsPage,
      postsLimit: params.postsLimit,
      itinerariesPage: params.itinerariesPage,
      itinerariesLimit: params.itinerariesLimit,
    },
  );
}

/**
 * Optional bonus BLG-13 helper: fetches the authenticated user's itineraries
 * for attachment selection. Returns null if the endpoint is unavailable so
 * mandatory blog authoring is never blocked.
 */
export async function listOwnedItinerariesForAttachment(): Promise<
  OwnedItineraryOption[] | null
> {
  try {
    const response = await apiClient.get<{
      items?: Array<{
        id?: string;
        _id?: string;
        title: string;
        visibility?: 'Private' | 'Public';
        numberOfDays?: number;
      }>;
      data?: Array<{
        id?: string;
        _id?: string;
        title: string;
        visibility?: 'Private' | 'Public';
        numberOfDays?: number;
      }>;
    }>('/itineraries', { page: 1, limit: 50 });
    const raw = response.items ?? response.data ?? [];
    return raw
      .filter((item) => Boolean(item.id || item._id))
      .map((item) => ({
        id: String(item.id ?? item._id),
        title: item.title,
        visibility: item.visibility ?? 'Private',
        numberOfDays: item.numberOfDays,
      }));
  } catch {
    return null;
  }
}
