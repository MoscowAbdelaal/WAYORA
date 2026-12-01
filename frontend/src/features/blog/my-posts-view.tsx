'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { BlogPostSummary } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { StatusBadge } from '../../components/ui/status-badge';
import { deleteBlogPost, listMyPosts } from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  formatBlogDate,
  getApiErrorStatus,
} from '../../lib/utils/blog-format';
import { PaginationControls } from './pagination-controls';

const PAGE_LIMIT = 10;

export function MyPostsView() {
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listMyPosts({ page, limit: PAGE_LIMIT })
      .then((data) => {
        if (cancelled) return;
        setPosts(data.items ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 0);
        setAuthRequired(false);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (cancelled) return;
        const status = getApiErrorStatus(error);
        if (status === 401 || status === 403) {
          setAuthRequired(true);
          setErrorMessage(null);
        } else {
          setErrorMessage(
            extractApiErrorMessage(
              error,
              'Could not load your posts. Please retry.',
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
  }, [page, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setAuthRequired(false);
    setErrorMessage(null);
    setReloadKey((k) => k + 1);
  }

  async function handleConfirmDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await deleteBlogPost(id);
      setPosts((prev) => prev.filter((item) => item.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
      setConfirmDeleteId(null);
      setStatusMessage('Post deleted successfully.');
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, 'Could not delete post. Please retry.'),
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="py-10">
      <Container>
        <div className="mb-4">
          <Link
            href="/blog"
            className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            ← Back to Blog & Community
          </Link>
        </div>

        <PageHeader
          title="My Blog Posts"
          description="Manage your draft and published travel stories. Draft posts remain private and are never visible on public feeds or author profiles."
          actions={
            <Link
              href="/blog/new"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              Write a new post
            </Link>
          }
        />

        {statusMessage && (
          <div className="mb-6">
            <FeedbackMessage tone="success" title={statusMessage} />
          </div>
        )}

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading your posts"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading your posts...</span>
          </div>
        ) : authRequired ? (
          <FeedbackMessage
            tone="info"
            title="Sign in required"
            action={
              <Link
                href="/blog"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              >
                Browse public blog
              </Link>
            }
          >
            Sign in with a registered user account to view and manage your draft and published blog posts.
          </FeedbackMessage>
        ) : errorMessage ? (
          <FeedbackMessage
            tone="error"
            title="Unable to load your posts"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={handleRetry}
              >
                Retry
              </Button>
            }
          >
            {errorMessage}
          </FeedbackMessage>
        ) : posts.length === 0 ? (
          <EmptyState
            title="You haven't written any posts yet"
            description="Start a private draft or publish your first travel story to share with the WAYORA community."
          />
        ) : (
          <>
            <div className="space-y-4">
              {posts.map((post) => {
                const isConfirming = confirmDeleteId === post.id;
                return (
                  <Card key={post.id} className="space-y-4">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                            {post.title}
                          </h2>
                          <StatusBadge status={post.status} />
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Created {formatBlogDate(post.createdAt)} •{' '}
                          {post.likeCount} {post.likeCount === 1 ? 'like' : 'likes'} •{' '}
                          {post.commentCount}{' '}
                          {post.commentCount === 1 ? 'comment' : 'comments'}
                          {post.status === 'Draft' &&
                            ' • Private draft (not publicly visible)'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {post.status === 'Published' && (
                          <Link
                            href={`/blog/${encodeURIComponent(post.id)}`}
                            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            View public post
                          </Link>
                        )}
                        <Link
                          href={`/blog/${encodeURIComponent(post.id)}/edit`}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Edit
                        </Link>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => setConfirmDeleteId(post.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div
                        role="alertdialog"
                        aria-label={`Confirm deletion of ${post.title}`}
                        className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/60"
                      >
                        <p className="text-xs font-medium text-red-900 dark:text-red-200">
                          Delete &ldquo;{post.title}&rdquo;? Deleted posts are removed from public feeds and your post list.
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            isLoading={deletingId === post.id}
                            onClick={() => handleConfirmDelete(post.id)}
                          >
                            Confirm delete
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={deletingId === post.id}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>

            <PaginationControls
              page={page}
              totalPages={totalPages}
              total={total}
              itemLabel="posts"
              onPageChange={setPage}
              isLoading={isLoading}
            />
          </>
        )}
      </Container>
    </div>
  );
}
