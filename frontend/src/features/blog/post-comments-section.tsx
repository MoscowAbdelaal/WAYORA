'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { AuthUser, BlogComment } from '../../types/blog';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import {
  createPostComment,
  deleteComment,
  updateComment,
} from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  formatBlogDate,
  MAX_COMMENT_LENGTH,
} from '../../lib/utils/blog-format';
import { ReportContentPanel } from './report-content-panel';
import { apiFieldErrors } from '../../lib/api/field-errors';
import { PaginationControls } from './pagination-controls';

const COMMENTS_PER_PAGE = 10;

export interface PostCommentsSectionProps {
  postId: string;
  initialComments: BlogComment[];
  currentUser: AuthUser | null;
  onCommentCountChange?: (delta: number) => void;
}

export function PostCommentsSection({
  postId,
  initialComments,
  currentUser,
  onCommentCountChange,
}: PostCommentsSectionProps) {
  const [comments, setComments] = useState<BlogComment[]>(initialComments);
  const [page, setPage] = useState(1);
  const [newContent, setNewContent] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldError, setCreateFieldError] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldError, setEditFieldError] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isRegisteredUser =
    currentUser !== null && currentUser.role === 'Registered User';
  const totalPages = Math.max(1, Math.ceil(comments.length / COMMENTS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const visibleComments = comments.slice((currentPage - 1) * COMMENTS_PER_PAGE, currentPage * COMMENTS_PER_PAGE);

  async function handleCreateComment(event: FormEvent) {
    event.preventDefault();
    if (isCreating) return;

    const trimmed = newContent.trim();
    if (!trimmed) {
      setCreateError('Comment cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_COMMENT_LENGTH) {
      setCreateError(
        `Comment must be at most ${MAX_COMMENT_LENGTH} characters.`,
      );
      return;
    }

    setIsCreating(true);
    setCreateError(null);
    setCreateFieldError('');
    setStatusMessage(null);

    try {
      const created = await createPostComment(postId, trimmed);
      setComments((prev) => [...prev, created]);
      setPage(Math.ceil((comments.length + 1) / COMMENTS_PER_PAGE));
      setNewContent('');
      setStatusMessage('Comment posted.');
      onCommentCountChange?.(1);
    } catch (error) {
      const fieldError = apiFieldErrors(error).content;
      if (fieldError) setCreateFieldError(fieldError);
      else setCreateError(extractApiErrorMessage(error, 'Could not post comment. Please retry.'));
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSaveEdit(commentId: string) {
    if (isUpdating) return;
    const trimmed = editContent.trim();
    if (!trimmed) {
      setEditError('Comment cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_COMMENT_LENGTH) {
      setEditError(`Comment must be at most ${MAX_COMMENT_LENGTH} characters.`);
      return;
    }

    setIsUpdating(true);
    setEditError(null);
    setEditFieldError('');
    setStatusMessage(null);

    try {
      const updated = await updateComment(commentId, trimmed);
      setComments((prev) =>
        prev.map((item) => (item.id === commentId ? updated : item)),
      );
      setEditingId(null);
      setEditContent('');
      setStatusMessage('Comment updated.');
    } catch (error) {
      const fieldError = apiFieldErrors(error).content;
      if (fieldError) setEditFieldError(fieldError);
      else setEditError(extractApiErrorMessage(error, 'Could not update comment.'));
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleConfirmDelete(commentId: string) {
    if (deletingId) return;
    setDeletingId(commentId);
    setDeleteError(null);
    setStatusMessage(null);

    try {
      await deleteComment(commentId);
      setComments((prev) => prev.filter((item) => item.id !== commentId));
      setConfirmDeleteId(null);
      setStatusMessage('Comment deleted.');
      onCommentCountChange?.(-1);
    } catch (error) {
      setDeleteError(
        extractApiErrorMessage(error, 'Could not delete comment.'),
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section aria-labelledby="comments-heading" className="space-y-6">
      <div className="flex items-center justify-between">
        <h2
          id="comments-heading"
          className="text-xl font-semibold text-zinc-900 dark:text-zinc-50"
        >
          Comments ({comments.length})
        </h2>
      </div>

      {statusMessage && (
        <FeedbackMessage tone="success" title={statusMessage} />
      )}
      {deleteError && (
        <FeedbackMessage tone="error" title="Could not delete comment">
          {deleteError}
        </FeedbackMessage>
      )}

      <Card>
        {isRegisteredUser ? (
          <form onSubmit={handleCreateComment} className="space-y-3">
            <label
              htmlFor="new-comment-input"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Add a comment
            </label>
            <textarea
              id="new-comment-input"
              rows={3}
              maxLength={MAX_COMMENT_LENGTH}
              value={newContent}
              onChange={(e) => { setNewContent(e.target.value); setCreateFieldError(''); }}
              aria-invalid={createFieldError ? true : undefined}
              aria-describedby={createFieldError ? 'new-comment-error' : undefined}
              placeholder="Share your thoughts or travel tips..."
              className="w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            {createFieldError && <p id="new-comment-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{createFieldError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-zinc-500">
                {newContent.trim().length}/{MAX_COMMENT_LENGTH} characters
              </span>
              <Button type="submit" size="sm" isLoading={isCreating}>
                Post comment
              </Button>
            </div>
            {createError && (
              <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                {createError}
              </p>
            )}
          </form>
        ) : currentUser === null ? (
          <FeedbackMessage tone="info" title="Sign in to join the conversation" action={<Link href={`/login?next=${encodeURIComponent(`/blog/${postId}#comments-heading`)}`} className="font-semibold underline underline-offset-4">Sign in and return to this post</Link>}>
            Registered users can comment on published posts and report inappropriate content.
          </FeedbackMessage>
        ) : (
          <FeedbackMessage tone="info" title="Comments are for registered users">
            You can read this conversation. Commenting and reporting are available to registered users.
          </FeedbackMessage>
        )}
      </Card>

      {comments.length === 0 ? (
        <EmptyState
          title="No comments yet"
          description="Be the first traveler to share a tip or reaction on this post."
        />
      ) : (
        <ul className="space-y-4">
          {visibleComments.map((comment) => {
            const isOwner =
              isRegisteredUser && currentUser?.id === comment.authorId;
            const isEditing = editingId === comment.id;
            const isConfirmingDelete = confirmDeleteId === comment.id;

            return (
              <li key={comment.id}>
                <Card className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <div className="flex items-center gap-2">
                      {isOwner ? (
                        <span className="font-medium">You</span>
                      ) : comment.authorName === 'Deleted user' ? (
                        <span className="font-medium">Deleted user</span>
                      ) : (
                        <Link
                          href={`/authors/${encodeURIComponent(comment.authorId)}`}
                          className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                        >
                          {comment.authorName ?? 'Author profile'}
                        </Link>
                      )}
                      <span aria-hidden="true">•</span>
                      <time dateTime={comment.createdAt}>
                        {formatBlogDate(comment.createdAt)}
                      </time>
                      {comment.updatedAt &&
                        comment.updatedAt !== comment.createdAt && (
                          <span className="italic">(edited)</span>
                        )}
                    </div>

                    {isOwner && !isEditing && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditContent(comment.content);
                            setEditError(null);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => setConfirmDeleteId(comment.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <label
                        htmlFor={`edit-comment-${comment.id}`}
                        className="sr-only"
                      >
                        Edit comment
                      </label>
                      <textarea
                        id={`edit-comment-${comment.id}`}
                        rows={3}
                        maxLength={MAX_COMMENT_LENGTH}
                        value={editContent}
                        onChange={(e) => { setEditContent(e.target.value); setEditFieldError(''); }}
                        aria-invalid={editFieldError ? true : undefined}
                        aria-describedby={editFieldError ? `edit-comment-error-${comment.id}` : undefined}
                        className="w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      {editFieldError && <p id={`edit-comment-error-${comment.id}`} role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{editFieldError}</p>}
                      {editError && (
                        <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                          {editError}
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          isLoading={isUpdating}
                          onClick={() => handleSaveEdit(comment.id)}
                        >
                          Save changes
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isUpdating}
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                      {comment.content}
                    </p>
                  )}

                  {isConfirmingDelete && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm comment deletion"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/60"
                    >
                      <p className="text-xs font-medium text-red-900 dark:text-red-200">
                        Delete this comment permanently? This action cannot be undone.
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          isLoading={deletingId === comment.id}
                          onClick={() => handleConfirmDelete(comment.id)}
                        >
                          Confirm delete
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={deletingId === comment.id}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {!isOwner && !isEditing && (
                    <div className="pt-1">
                      <ReportContentPanel
                        contentType="comment"
                        contentId={comment.id}
                        isAuthenticated={isRegisteredUser}
                        loginHref={currentUser ? undefined : `/login?next=${encodeURIComponent(`/blog/${postId}#comments-heading`)}`}
                        label="Report comment"
                      />
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {comments.length > 0 && <PaginationControls page={currentPage} totalPages={totalPages} total={comments.length} itemLabel="comments" onPageChange={setPage} />}
    </section>
  );
}
