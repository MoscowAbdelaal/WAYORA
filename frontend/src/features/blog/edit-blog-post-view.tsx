'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AuthUser, BlogPost } from '../../types/blog';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { getCurrentUser } from '../../lib/api/auth';
import { getPublishedPost, listMyPosts } from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  getApiErrorStatus,
} from '../../lib/utils/blog-format';
import { BlogPostForm } from './blog-post-form';

export function EditBlogPostView({ postId }: { postId: string }) {
  const [post, setPost] = useState<BlogPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authState, setAuthState] = useState<'ok' | 'unauthenticated' | 'forbidden'>('ok');
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function fetchForEdit() {
      try {
        const user: AuthUser | null = await getCurrentUser();
        if (cancelled) return;
        if (!user || user.role !== 'Registered User') {
          setAuthState('unauthenticated');
          return;
        }

        try {
          const published = await getPublishedPost(postId);
          if (cancelled) return;
          if (published.authorId !== user.id) {
            setAuthState('forbidden');
            return;
          }
          setPost(published);
          return;
        } catch (err) {
          const status = getApiErrorStatus(err);
          if (status !== 404) {
            throw err;
          }
        }

        const mine = await listMyPosts({ page: 1, limit: 100 });
        if (cancelled) return;
        const summary = (mine.items ?? []).find((item) => item.id === postId);
        if (!summary) {
          setNotFound(true);
          return;
        }
        setPost({
          id: summary.id,
          title: summary.title,
          body: '',
          tags: [],
          status: summary.status,
          authorId: user.id,
          images: [],
          createdAt: summary.createdAt,
          likeCount: summary.likeCount,
          commentCount: summary.commentCount,
        });
      } catch (error) {
        if (cancelled) return;
        const status = getApiErrorStatus(error);
        if (status === 401 || status === 403) {
          setAuthState('unauthenticated');
        } else {
          setErrorMessage(
            extractApiErrorMessage(
              error,
              'Could not load post for editing. Please retry.',
            ),
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void fetchForEdit();
    return () => {
      cancelled = true;
    };
  }, [postId, reloadKey]);

  function handleRetry() {
    setIsLoading(true);
    setAuthState('ok');
    setNotFound(false);
    setErrorMessage(null);
    setReloadKey((k) => k + 1);
  }

  if (isLoading) {
    return (
      <main className="py-10">
        <Container className="max-w-3xl">
          <div
            role="status"
            aria-label="Loading post editor"
            className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <Spinner size="lg" />
            <span>Loading post editor...</span>
          </div>
        </Container>
      </main>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <main className="py-10">
        <Container className="max-w-3xl">
          <FeedbackMessage
            tone="info"
            title="Sign in required"
            action={
              <Link
                href="/blog"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              >
                Back to blog
              </Link>
            }
          >
            Sign in with a registered user account to edit your blog posts.
          </FeedbackMessage>
        </Container>
      </main>
    );
  }

  if (authState === 'forbidden') {
    return (
      <main className="py-10">
        <Container className="max-w-3xl">
          <FeedbackMessage
            tone="error"
            title="Permission denied"
            action={
              <Link
                href={`/blog/${encodeURIComponent(postId)}`}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              >
                View post
              </Link>
            }
          >
            Only the original author can edit or delete this post.
          </FeedbackMessage>
        </Container>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="py-10">
        <Container className="max-w-3xl">
          <FeedbackMessage
            tone="info"
            title="Post not found"
            action={
              <Link
                href="/blog/mine"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Go to My Posts
              </Link>
            }
          >
            This post does not exist, has been deleted, or belongs to another author.
          </FeedbackMessage>
        </Container>
      </main>
    );
  }

  if (errorMessage) {
    return (
      <main className="py-10">
        <Container className="max-w-3xl">
          <FeedbackMessage
            tone="error"
            title="Unable to load post editor"
            action={
              <Button variant="outline" size="sm" onClick={handleRetry}>
                Retry
              </Button>
            }
          >
            {errorMessage}
          </FeedbackMessage>
        </Container>
      </main>
    );
  }

  return post ? <BlogPostForm mode="edit" initialPost={post} /> : null;
}
