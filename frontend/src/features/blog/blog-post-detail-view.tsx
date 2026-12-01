'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { AuthUser, BlogPostDetail } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { StatusBadge } from '../../components/ui/status-badge';
import { getCurrentUser } from '../../lib/api/auth';
import {
  deleteBlogPost,
  getPublishedPost,
  likePost,
  unlikePost,
} from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  formatBlogDate,
  getApiErrorStatus,
} from '../../lib/utils/blog-format';
import { PostCommentsSection } from './post-comments-section';
import { ReportContentPanel } from './report-content-panel';

export function BlogPostDetailView({ postId }: { postId: string }) {
  const router = useRouter();
  const [post, setPost] = useState<BlogPostDetail | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [isLiking, setIsLiking] = useState(false);
  const [likeError, setLikeError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getPublishedPost(postId), getCurrentUser()])
      .then(([detail, user]) => {
        if (cancelled) return;
        setPost(detail);
        setLikeCount(detail.likeCount ?? 0);
        setCurrentUser(user);
        setNotFound(false);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (cancelled) return;
        const status = getApiErrorStatus(error);
        if (status === 404) {
          setNotFound(true);
          setErrorMessage(null);
        } else {
          setNotFound(false);
          setErrorMessage(
            extractApiErrorMessage(
              error,
              'Could not load this blog post. Please retry.',
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [postId, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setNotFound(false);
    setErrorMessage(null);
    setReloadKey((k) => k + 1);
  }

  const isRegisteredUser =
    currentUser !== null && currentUser.role === 'Registered User';
  const isAuthor =
    isRegisteredUser && post !== null && currentUser?.id === post.authorId;

  async function handleToggleLike() {
    if (!post || isLiking) return;
    if (!isRegisteredUser) {
      if (!currentUser) {
        router.push(`/login?next=${encodeURIComponent(`/blog/${post.id}`)}`);
        return;
      }
      setLikeError('Please sign in with a registered user account to like posts.');
      return;
    }

    const previousLiked = liked;
    const previousCount = likeCount;
    const nextLiked = !previousLiked;

    // Optimistic update with full rollback on failure
    setLiked(nextLiked);
    setLikeCount(Math.max(0, previousCount + (nextLiked ? 1 : -1)));
    setIsLiking(true);
    setLikeError(null);

    try {
      const result = nextLiked
        ? await likePost(post.id)
        : await unlikePost(post.id);
      setLiked(result.liked);
      setLikeCount(result.likeCount);
    } catch (error) {
      setLiked(previousLiked);
      setLikeCount(previousCount);
      setLikeError(
        extractApiErrorMessage(error, 'Could not update like. Please retry.'),
      );
    } finally {
      setIsLiking(false);
    }
  }

  async function handleDeletePost() {
    if (!post || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteBlogPost(post.id);
      router.push('/blog/mine');
    } catch (error) {
      setDeleteError(
        extractApiErrorMessage(error, 'Could not delete this post.'),
      );
      setIsDeleting(false);
    }
  }

  return (
    <div className="py-10">
      <Container className="max-w-4xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/blog"
            className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            ← Back to Blog & Community
          </Link>
          {isAuthor && post && (
            <div className="flex items-center gap-2">
              <Link
                href={`/blog/${encodeURIComponent(post.id)}/edit`}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Edit post
              </Link>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                Delete post
              </Button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading blog post"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading post...</span>
          </div>
        ) : notFound ? (
          <FeedbackMessage
            tone="info"
            title="Post unavailable"
            action={
              <Link
                href="/blog"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Browse published posts
              </Link>
            }
          >
            This blog post may be a private draft, deleted by its author, hidden by moderation, or does not exist.
          </FeedbackMessage>
        ) : errorMessage ? (
          <FeedbackMessage
            tone="error"
            title="Unable to load post"
            action={
              <Button variant="outline" size="sm" onClick={handleRetry}>
                Retry
              </Button>
            }
          >
            {errorMessage}
          </FeedbackMessage>
        ) : post ? (
          <div className="space-y-8">
            {confirmDelete && (
              <FeedbackMessage
                tone="error"
                title="Confirm post deletion"
                action={
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      isLoading={isDeleting}
                      onClick={handleDeletePost}
                    >
                      Yes, delete post
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isDeleting}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                  </>
                }
              >
                Deleting this post removes it from public listings and cannot be undone.
                {deleteError && <p className="mt-2 font-medium">{deleteError}</p>}
              </FeedbackMessage>
            )}

            <article>
              <Card className="space-y-6">
                <header className="space-y-3 border-b border-zinc-100 pb-5 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/authors/${encodeURIComponent(post.authorId)}`}
                        className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {post.authorName || 'View author profile'}
                      </Link>
                      <span aria-hidden="true">•</span>
                      <time dateTime={post.createdAt}>
                        Published {formatBlogDate(post.createdAt)}
                      </time>
                    </div>
                    <StatusBadge status={post.status} />
                  </div>

                  <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {post.title}
                  </h1>

                  {post.tags && post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {post.tags.map((tag) => (
                        <Link
                          key={tag}
                          href={`/blog/tags/${encodeURIComponent(tag)}`}
                          className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-blue-100 hover:text-blue-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-blue-950 dark:hover:text-blue-300"
                        >
                          #{tag}
                        </Link>
                      ))}
                    </div>
                  )}
                </header>

                {post.images && post.images.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {post.images.map((image) => (
                      <Image
                        key={image.assetId}
                        src={image.url}
                        alt={`Photo from ${post.title}`}
                        width={1200}
                        height={800}
                        unoptimized
                        className="aspect-[3/2] w-full rounded-card border border-line object-cover"
                      />
                    ))}
                  </div>
                )}

                <div className="whitespace-pre-wrap text-base leading-7 text-zinc-800 dark:text-zinc-200">
                  {post.body}
                </div>

                {post.itinerary && post.itinerary.visibility === 'Public' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          Attached Public Itinerary
                        </p>
                        <h3 className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                          {post.itinerary.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                          {post.itinerary.numberOfDays}{' '}
                          {post.itinerary.numberOfDays === 1 ? 'day' : 'days'} • Starts{' '}
                          {formatBlogDate(post.itinerary.startDate)}
                          {post.itinerary.countries?.length > 0
                            ? ` • ${post.itinerary.countries.join(', ')}`
                            : ''}
                        </p>
                      </div>
                      <StatusBadge status="Public" />
                    </div>
                  </div>
                )}

                <footer className="space-y-4 border-t border-zinc-100 pt-5 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Button
                        variant={liked ? 'primary' : 'outline'}
                        size="sm"
                        isLoading={isLiking}
                        aria-pressed={liked}
                        onClick={handleToggleLike}
                      >
                        {liked ? 'Unlike' : 'Like'} ({likeCount})
                      </Button>
                      <span className="text-sm text-zinc-600 dark:text-zinc-400">
                        {post.commentCount ?? post.comments.length}{' '}
                        {(post.commentCount ?? post.comments.length) === 1
                          ? 'comment'
                          : 'comments'}
                      </span>
                    </div>

                    {!isAuthor && (
                      <ReportContentPanel
                        contentType="post"
                        contentId={post.id}
                        isAuthenticated={isRegisteredUser}
                        loginHref={currentUser ? undefined : `/login?next=${encodeURIComponent(`/blog/${post.id}`)}`}
                        label="Report post"
                      />
                    )}
                  </div>

                  {likeError && (
                    <FeedbackMessage tone="error" title="Like action unavailable">
                      {likeError}
                    </FeedbackMessage>
                  )}
                </footer>
              </Card>
            </article>

            <PostCommentsSection
              postId={post.id}
              initialComments={post.comments ?? []}
              currentUser={currentUser}
              onCommentCountChange={(delta) =>
                setPost((prev) =>
                  prev
                    ? {
                        ...prev,
                        commentCount: Math.max(0, (prev.commentCount ?? 0) + delta),
                      }
                    : prev,
                )
              }
            />
          </div>
        ) : null}
      </Container>
    </div>
  );
}
