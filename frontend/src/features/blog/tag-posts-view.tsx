'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { BlogPost } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { listPostsByTag } from '../../lib/api/blog';
import { extractApiErrorMessage } from '../../lib/utils/blog-format';
import { BlogPostCard } from './blog-post-card';
import { PaginationControls } from './pagination-controls';

const PAGE_LIMIT = 10;

export function TagPostsView({ tag }: { tag: string }) {
  const decodedTag = decodeURIComponent(tag);
  const [page, setPage] = useState(1);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listPostsByTag(decodedTag, {
      page,
      limit: PAGE_LIMIT,
    })
      .then((data) => {
        if (cancelled) return;
        setPosts(data.items ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 0);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setErrorMessage(
          extractApiErrorMessage(
            error,
            `Could not load posts tagged #${decodedTag}.`,
          ),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [decodedTag, page, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setErrorMessage(null);
    setReloadKey((k) => k + 1);
  }

  return (
    <main className="py-10">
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
          title={`Posts tagged #${decodedTag}`}
          description="Published travel posts matching this exact tag (case-insensitive)."
        />

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading tagged posts"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading posts tagged #{decodedTag}...</span>
          </div>
        ) : errorMessage ? (
          <FeedbackMessage
            tone="error"
            title="Could not load tagged posts"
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
            title={`No published posts for #${decodedTag}`}
            description="No published posts currently use this tag. Explore the main blog feed to discover other stories."
          />
        ) : (
          <>
            <div className="grid gap-5">
              {posts.map((post) => (
                <BlogPostCard key={post.id} post={post} />
              ))}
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
    </main>
  );
}
