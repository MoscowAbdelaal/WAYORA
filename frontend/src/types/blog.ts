export type BlogPostStatus = 'Draft' | 'Published';

export interface BlogPostImage {
  assetId: string;
  url: string;
}

export interface BlogPostItinerarySummary {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  numberOfDays: number;
  visibility: 'Private' | 'Public';
}

export interface BlogPost {
  id: string;
  title: string;
  body: string;
  excerpt?: string;
  tags: string[];
  status: BlogPostStatus;
  authorId: string;
  authorName?: string;
  itineraryId?: string | null;
  itinerary?: BlogPostItinerarySummary | null;
  images: BlogPostImage[];
  createdAt: string;
  updatedAt?: string;
  likeCount: number;
  commentCount: number;
  interactionScore?: number;
}

export interface BlogComment {
  id: string;
  postId: string;
  authorId: string;
  authorName?: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BlogPostDetail extends BlogPost {
  comments: BlogComment[];
}

export interface BlogPostSummary {
  id: string;
  title: string;
  status: BlogPostStatus;
  createdAt: string;
  likeCount: number;
  commentCount: number;
}

export interface PaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
}

export interface PaginatedList<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
  pagination?: PaginationMetadata;
}

export interface BlogPostLikeResult {
  liked: boolean;
  likeCount: number;
}

export interface PublicAuthorSummary {
  id: string;
  name: string;
  joinedAt: string;
}

export interface PublicAuthorItinerarySummary {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  numberOfDays: number;
  visibility: 'Public';
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthorProfile {
  author: PublicAuthorSummary;
  posts: PaginatedList<BlogPost>;
  itineraries: PaginatedList<PublicAuthorItinerarySummary>;
}

export type ReportableContentType = 'post' | 'comment' | 'review' | 'itinerary';

export interface ContentReport {
  id: string;
  reporterId: string;
  contentType: ReportableContentType;
  contentId: string;
  reason: string;
  status: 'Open' | 'Resolved' | 'Dismissed';
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email?: string;
  name?: string;
  role: string;
}

export interface OwnedItineraryOption {
  id: string;
  title: string;
  visibility: 'Private' | 'Public';
  numberOfDays?: number;
}
