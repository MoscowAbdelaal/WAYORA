'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { BlogPost } from '../../types/blog';
import { Card } from '../../components/ui/card';
import { StatusBadge } from '../../components/ui/status-badge';
import { formatBlogDate } from '../../lib/utils/blog-format';

export interface BlogPostCardProps {
  post: BlogPost;
  showInteractionScore?: boolean;
  onTagSelect?: (tag: string) => void;
}

export function BlogPostCard({
  post,
  showInteractionScore = false,
  onTagSelect,
}: BlogPostCardProps) {
  const excerpt =
    post.excerpt && post.excerpt.trim().length > 0
      ? post.excerpt
      : post.body.length > 160
        ? `${post.body.slice(0, 160).trimEnd()}...`
        : post.body;
  const interactionScore =
    post.interactionScore ?? (post.likeCount ?? 0) + (post.commentCount ?? 0);

  return (
    <Card className="flex flex-col justify-between gap-4 transition-shadow hover:shadow-md">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/authors/${encodeURIComponent(post.authorId)}`}
              className="font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              {post.authorName || 'View author profile'}
            </Link>
            <span aria-hidden="true">•</span>
            <time dateTime={post.createdAt}>{formatBlogDate(post.createdAt)}</time>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={post.status} />
            {showInteractionScore && (
              <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                Score: {interactionScore}
              </span>
            )}
          </div>
        </div>

        <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          <Link
            href={`/blog/${encodeURIComponent(post.id)}`}
            className="hover:text-blue-600 focus-visible:outline-none focus-visible:underline dark:hover:text-blue-400"
          >
            {post.title}
          </Link>
        </h2>

        <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          {excerpt}
        </p>

        {post.images && post.images.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1">
            {post.images.slice(0, 3).map((image) => (
              <Image
                key={image.assetId}
                src={image.url}
                alt={`Attachment for ${post.title}`}
                width={224}
                height={160}
                unoptimized
                className="aspect-[7/5] h-20 w-28 shrink-0 rounded-control border border-line object-cover"
              />
            ))}
            {post.images.length > 3 && (
              <span className="text-xs text-zinc-500">
                +{post.images.length - 3} more
              </span>
            )}
          </div>
        )}

        {post.itinerary && post.itinerary.visibility === 'Public' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span className="font-semibold">Attached itinerary:</span>{' '}
            {post.itinerary.title} ({post.itinerary.numberOfDays}{' '}
            {post.itinerary.numberOfDays === 1 ? 'day' : 'days'})
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <div className="flex flex-wrap gap-1.5">
          {(post.tags ?? []).map((tag) =>
            onTagSelect ? (
              <button
                key={tag}
                type="button"
                onClick={() => onTagSelect(tag)}
                className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-blue-100 hover:text-blue-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-blue-950 dark:hover:text-blue-300"
              >
                #{tag}
              </button>
            ) : (
              <Link
                key={tag}
                href={`/blog/tags/${encodeURIComponent(tag)}`}
                className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-blue-100 hover:text-blue-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-blue-950 dark:hover:text-blue-300"
              >
                #{tag}
              </Link>
            ),
          )}
        </div>

        <div className="flex items-center gap-4 text-xs font-medium text-zinc-600 dark:text-zinc-400">
          <span>{post.likeCount ?? 0} {post.likeCount === 1 ? 'like' : 'likes'}</span>
          <span>
            {post.commentCount ?? 0}{' '}
            {post.commentCount === 1 ? 'comment' : 'comments'}
          </span>
          <Link
            href={`/blog/${encodeURIComponent(post.id)}`}
            className="text-blue-700 hover:underline dark:text-blue-400"
          >
            Read post →
          </Link>
        </div>
      </div>
    </Card>
  );
}
