'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AuthorProfile } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { StatusBadge } from '../../components/ui/status-badge';
import { getAuthorProfile } from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  formatBlogDate,
  getApiErrorStatus,
} from '../../lib/utils/blog-format';
import { BlogPostCard } from './blog-post-card';
import { PaginationControls } from './pagination-controls';

const PAGE_LIMIT = 10;

export function AuthorProfileView({ authorId }: { authorId: string }) {
  const [profile, setProfile] = useState<AuthorProfile | null>(null);
  const [postsPage, setPostsPage] = useState(1);
  const [itinerariesPage, setItinerariesPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAuthorProfile(authorId, {
      postsPage,
      postsLimit: PAGE_LIMIT,
      itinerariesPage,
      itinerariesLimit: PAGE_LIMIT,
    })
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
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
              'Could not load author profile. Please retry.',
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
  }, [authorId, postsPage, itinerariesPage, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setErrorMessage(null);
    setNotFound(false);
    setReloadKey((k) => k + 1);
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

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading author profile"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading author profile...</span>
          </div>
        ) : notFound ? (
          <FeedbackMessage
            tone="info"
            title="Author profile unavailable"
            action={
              <Link
                href="/blog"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Explore Blog & Community
              </Link>
            }
          >
            This author profile does not exist or is no longer publicly available.
          </FeedbackMessage>
        ) : errorMessage ? (
          <FeedbackMessage
            tone="error"
            title="Unable to load author profile"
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
        ) : profile ? (
          <div className="space-y-10">
            <PageHeader
              title={profile.author.name}
              description={`WAYORA community member since ${formatBlogDate(profile.author.joinedAt)}. Only published blog posts and public itineraries are displayed.`}
            />

            <section aria-labelledby="author-posts-heading" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2
                  id="author-posts-heading"
                  className="text-xl font-semibold text-zinc-900 dark:text-zinc-50"
                >
                  Published Blog Posts ({profile.posts.total})
                </h2>
              </div>

              {profile.posts.items.length === 0 ? (
                <EmptyState
                  title="No published posts yet"
                  description={`${profile.author.name} has not published any public blog posts yet.`}
                />
              ) : (
                <>
                  <div className="grid gap-5">
                    {profile.posts.items.map((post) => (
                      <BlogPostCard key={post.id} post={post} />
                    ))}
                  </div>
                  <PaginationControls
                    page={profile.posts.page}
                    totalPages={profile.posts.totalPages}
                    total={profile.posts.total}
                    itemLabel="published posts"
                    onPageChange={setPostsPage}
                    isLoading={isLoading}
                  />
                </>
              )}
            </section>

            <section
              aria-labelledby="author-itineraries-heading"
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="author-itineraries-heading"
                  className="text-xl font-semibold text-zinc-900 dark:text-zinc-50"
                >
                  Public Itineraries ({profile.itineraries.total})
                </h2>
              </div>

              {profile.itineraries.items.length === 0 ? (
                <EmptyState
                  title="No public itineraries shared"
                  description={`${profile.author.name} has not shared any public itineraries yet.`}
                />
              ) : (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    {profile.itineraries.items.map((itinerary) => (
                      <Card key={itinerary.id} className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                            <Link
                              href={`/itineraries/explore/${encodeURIComponent(itinerary.id)}`}
                              className="rounded underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                            >
                              {itinerary.title}
                              <span className="sr-only"> public itinerary</span>
                            </Link>
                          </h3>
                          <StatusBadge status="Public" />
                        </div>
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">
                          {itinerary.numberOfDays}{' '}
                          {itinerary.numberOfDays === 1 ? 'day' : 'days'} • Starts{' '}
                          {formatBlogDate(itinerary.startDate)}
                        </p>
                        {itinerary.countries && itinerary.countries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {itinerary.countries.map((country) => (
                              <span
                                key={country}
                                className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                              >
                                {country}
                              </span>
                            ))}
                          </div>
                        )}
                        <Link
                          href={`/itineraries/explore/${encodeURIComponent(itinerary.id)}`}
                          className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline"
                        >
                          View public itinerary
                          <span className="sr-only">: {itinerary.title}</span>
                        </Link>
                      </Card>
                    ))}
                  </div>
                  <PaginationControls
                    page={profile.itineraries.page}
                    totalPages={profile.itineraries.totalPages}
                    total={profile.itineraries.total}
                    itemLabel="public itineraries"
                    onPageChange={setItinerariesPage}
                    isLoading={isLoading}
                  />
                </>
              )}
            </section>
          </div>
        ) : null}
      </Container>
    </div>
  );
}
