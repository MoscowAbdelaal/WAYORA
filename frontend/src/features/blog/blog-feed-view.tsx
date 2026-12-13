'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { AuthUser, BlogPost } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { TextField } from '../../components/ui/text-field';
import { getCurrentUser } from '../../lib/api/auth';
import { listPublishedPosts } from '../../lib/api/blog';
import { extractApiErrorMessage } from '../../lib/utils/blog-format';
import { BlogPostCard } from './blog-post-card';
import { PaginationControls } from './pagination-controls';
import { apiFieldErrors } from '../../lib/api/field-errors';

const PAGE_LIMIT = 10;

export function BlogFeedView({
  initialSearch = '',
  initialTag = '',
  initialPage = 1,
}: {
  initialSearch?: string;
  initialTag?: string;
  initialPage?: number;
}) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [activeSearch, setActiveSearch] = useState(initialSearch.trim());
  const [tagInput, setTagInput] = useState(initialTag);
  const [activeTag, setActiveTag] = useState(initialTag.trim().toLowerCase());
  const [page, setPage] = useState(initialPage);

  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isCurrentUserLoading, setIsCurrentUserLoading] = useState(true);

  const [reloadKey, setReloadKey] = useState(0);

  function changePage(nextPage: number) {
    const normalizedPage =
      Number.isSafeInteger(nextPage) && nextPage > 0 ? nextPage : 1;
    setPage(normalizedPage);
    const url = new URL(window.location.href);
    if (normalizedPage === 1) url.searchParams.delete('page');
    else url.searchParams.set('page', String(normalizedPage));
    window.history.replaceState(
      null,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    );
  }

  useEffect(() => {
    let cancelled = false;
    listPublishedPosts({
      page,
      limit: PAGE_LIMIT,
      search: activeSearch || undefined,
      tag: activeTag || undefined,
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
        const fields = apiFieldErrors(error);
        const searchFields = Object.fromEntries(Object.entries(fields).filter(([field]) => field === 'search' || field === 'tag'));
        setFieldErrors(searchFields);
        setErrorMessage(Object.keys(searchFields).length ? 'Review the highlighted search fields.' : extractApiErrorMessage(error, 'Could not load travel blog posts. Please retry.'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, activeSearch, activeTag, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setErrorMessage(null);
    setReloadKey((k) => k + 1);
  }

  useEffect(() => {
    let cancelled = false;
    void getCurrentUser()
      .then((user) => {
        if (!cancelled) setCurrentUser(user);
      })
      .finally(() => {
        if (!cancelled) setIsCurrentUserLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    const nextSearch = searchInput.trim();
    const nextTag = tagInput.trim().toLowerCase();
    changePage(1);
    setActiveSearch(nextSearch);
    setActiveTag(nextTag);
  }

  function handleClearFilters() {
    setFieldErrors({});
    setSearchInput('');
    setTagInput('');
    setActiveSearch('');
    setActiveTag('');
    changePage(1);
  }

  const isRegisteredUser =
    currentUser !== null && currentUser.role === 'Registered User';
  const hasFilters = Boolean(activeSearch || activeTag);

  return (
    <div className="py-10">
      <Container>
        <PageHeader
          title="Travel Blog & Community"
          description="Explore published travel stories, filter by destination tags, search ranked community guides, and discover public author profiles."
          actions={
            isCurrentUserLoading ? null : isRegisteredUser ? (
              <>
                <Link
                  href="/blog/mine"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  My posts
                </Link>
                <Link
                  href="/blog/new"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  Write a post
                </Link>
              </>
            ) : currentUser === null ? (
              <Link
                href={`/login?next=${encodeURIComponent('/blog/new')}`}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                Sign in to write a post
              </Link>
            ) : null
          }
        />

        <Card className="mb-8">
          <form
            onSubmit={handleSearchSubmit}
            className="grid gap-4 md:grid-cols-2"
          >
            <TextField
              id="blog-search-input"
              label="Search posts"
              placeholder="Search by title, tag, or author name..."
              hint="Search results are ranked by interaction score (likes + comments)."
              value={searchInput}
              onChange={(e) => { setSearchInput(e.target.value); setFieldErrors((current) => ({ ...current, search: '' })); }}
              maxLength={100}
              error={fieldErrors.search}
            />
            <TextField
              id="blog-tag-filter"
              label="Filter by tag"
              placeholder="e.g. cairo"
              hint="Exact tag match (case-insensitive)."
              value={tagInput}
              onChange={(e) => { setTagInput(e.target.value); setFieldErrors((current) => ({ ...current, tag: '' })); }}
              maxLength={30}
              error={fieldErrors.tag}
            />
            <div className="flex flex-wrap justify-end gap-2 md:col-span-2">
              <Button type="submit" isLoading={isLoading}>
                Apply
              </Button>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClearFilters}
                >
                  Clear
                </Button>
              )}
            </div>
          </form>

          {hasFilters && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              <span>Active filters:</span>
              {activeSearch && (
                <span className="rounded-full bg-blue-50 px-2.5 py-1 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  Keyword: &ldquo;{activeSearch}&rdquo; (ranked by engagement)
                </span>
              )}
              {activeTag && (
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                  Tag: #{activeTag}
                </span>
              )}
              {activeTag && (
                <Link
                  href={`/blog/tags/${encodeURIComponent(activeTag)}`}
                  className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  Open dedicated #{activeTag} page →
                </Link>
              )}
            </div>
          )}
        </Card>

        {!isCurrentUserLoading && currentUser === null && (
          <div className="mb-6">
            <FeedbackMessage tone="info" title="Browsing as a guest">
              You can read published posts, browse tags, and view public author profiles. Sign in with a registered user account to publish posts, like, comment, or report content.
            </FeedbackMessage>
          </div>
        )}

        {!isCurrentUserLoading && currentUser !== null && !isRegisteredUser && (
          <div className="mb-6">
            <FeedbackMessage tone="info" title="Browsing with read-only access">
              You can read published posts, browse tags, and view public author profiles. Publishing, liking, commenting, and reporting are available to registered users.
            </FeedbackMessage>
          </div>
        )}

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading blog posts"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading published stories...</span>
          </div>
        ) : errorMessage ? (
          <FeedbackMessage
            tone="error"
            title="Unable to load blog feed"
            action={
              <Button variant="outline" size="sm" onClick={handleRetry}>
                Retry
              </Button>
            }
          >
            {errorMessage}
          </FeedbackMessage>
        ) : posts.length === 0 ? (
          <EmptyState
            title={
              hasFilters
                ? 'No matching published posts found'
                : 'No published posts yet'
            }
            description={
              hasFilters
                ? 'Try adjusting or clearing your search keyword and tag filter.'
                : 'Be the first registered traveler to publish a story on WAYORA.'
            }
            actionText={hasFilters ? 'Clear filters' : undefined}
            onAction={hasFilters ? handleClearFilters : undefined}
          />
        ) : (
          <>
            <div className="grid gap-5">
              {posts.map((post) => (
                <BlogPostCard
                  key={post.id}
                  post={post}
                  showInteractionScore={Boolean(activeSearch)}
                />
              ))}
            </div>

            <PaginationControls
              page={page}
              totalPages={totalPages}
              total={total}
              itemLabel="posts"
              onPageChange={changePage}
              isLoading={isLoading}
            />
          </>
        )}
      </Container>
    </div>
  );
}
