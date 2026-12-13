'use client';

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type {
  BlogPost,
  BlogPostImage,
  BlogPostStatus,
  OwnedItineraryOption,
} from '../../types/blog';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { confirmAction } from '../../components/ui/confirm-action';
import { StatusBadge } from '../../components/ui/status-badge';
import { TextField } from '../../components/ui/text-field';
import { Combobox } from '../../components/ui/combobox';
import { apiFieldErrors } from '../../lib/api/field-errors';
import {
  attachPostImages,
  attachPostItinerary,
  createBlogPost,
  deleteBlogPost,
  listOwnedItinerariesForAttachment,
  removePostImage,
  updateBlogPost,
} from '../../lib/api/blog';
import {
  extractApiErrorMessage,
  getApiErrorStatus,
  MAX_BLOG_IMAGES,
  MAX_BLOG_TAGS,
  MAX_BLOG_TITLE_LENGTH,
  validateImageFiles,
  validateNewTag,
} from '../../lib/utils/blog-format';

export interface BlogPostFormProps {
  mode: 'create' | 'edit';
  initialPost?: BlogPost;
}

export function BlogPostForm({ mode, initialPost }: BlogPostFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(initialPost?.title ?? '');
  const [body, setBody] = useState(initialPost?.body ?? '');
  const [status, setStatus] = useState<BlogPostStatus>(
    initialPost?.status ?? 'Draft',
  );
  const [tags, setTags] = useState<string[]>(initialPost?.tags ?? []);
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);

  const [existingImages, setExistingImages] = useState<BlogPostImage[]>(
    initialPost?.images ?? [],
  );
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isUpdatingImages, setIsUpdatingImages] = useState(false);

  const [itineraries, setItineraries] = useState<OwnedItineraryOption[] | null>(
    null,
  );
  const [selectedItineraryId, setSelectedItineraryId] = useState(
    initialPost?.itineraryId ?? '',
  );
  const [isAttachingItinerary, setIsAttachingItinerary] = useState(false);

  const [isDirty, setIsDirty] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    title?: string;
    body?: string;
    tags?: string;
    itineraryId?: string;
    status?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Load optional BLG-13 owned itineraries (gracefully gated if unavailable)
  useEffect(() => {
    void listOwnedItinerariesForAttachment().then(setItineraries);
  }, []);

  // Protect unsaved content on browser unload
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  function handleAddTag() {
    const validation = validateNewTag(tagDraft, tags);
    if (!validation.valid) {
      setTagError(validation.error);
      return;
    }
    setTags((prev) => [...prev, validation.normalized]);
    setTagDraft('');
    setTagError(null);
    setIsDirty(true);
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags((prev) => prev.filter((item) => item !== tagToRemove));
    setTagError(null);
    setIsDirty(true);
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (selected.length === 0) return;

    const currentCount = existingImages.length + pendingFiles.length;
    const validation = validateImageFiles(selected, currentCount);
    if (!validation.valid) {
      setImageError(validation.error);
      return;
    }
    setImageError(null);

    if (mode === 'edit' && initialPost) {
      setIsUpdatingImages(true);
      setSuccessMessage(null);
      try {
        const updated = await attachPostImages(initialPost.id, selected);
        setExistingImages(updated.images ?? []);
        setSuccessMessage('Image(s) uploaded to post.');
      } catch (error) {
        setImageError(
          extractApiErrorMessage(error, 'Could not upload image(s).'),
        );
      } finally {
        setIsUpdatingImages(false);
      }
    } else {
      setPendingFiles((prev) => [...prev, ...selected]);
      setIsDirty(true);
    }
  }

  async function handleRemoveExistingImage(assetId: string) {
    if (!initialPost || isUpdatingImages) return;
    if (!await confirmAction({ title: 'Remove this image?', description: 'This image will be removed from the post.', confirmLabel: 'Remove image' })) return;
    setIsUpdatingImages(true);
    setImageError(null);
    setSuccessMessage(null);
    try {
      const updated = await removePostImage(initialPost.id, assetId);
      setExistingImages(updated.images ?? []);
      setSuccessMessage('Image removed from post.');
    } catch (error) {
      setImageError(
        extractApiErrorMessage(error, 'Could not remove image.'),
      );
    } finally {
      setIsUpdatingImages(false);
    }
  }

  function handleRemovePendingFile(index: number) {
    setPendingFiles((prev) => prev.filter((_, idx) => idx !== index));
    setIsDirty(true);
  }

  async function handleAttachItineraryNow() {
    if (!initialPost || !selectedItineraryId || isAttachingItinerary) return;
    setIsAttachingItinerary(true);
    setFormError(null);
    setSuccessMessage(null);
    try {
      await attachPostItinerary(initialPost.id, selectedItineraryId);
      setSuccessMessage('Itinerary reference attached to post.');
    } catch (error) {
      setFormError(
        extractApiErrorMessage(error, 'Could not attach itinerary.'),
      );
    } finally {
      setIsAttachingItinerary(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    const errors: { title?: string; body?: string } = {};

    if (!trimmedTitle) {
      errors.title = 'Title is required.';
    } else if (trimmedTitle.length > MAX_BLOG_TITLE_LENGTH) {
      errors.title = `Title must be at most ${MAX_BLOG_TITLE_LENGTH} characters.`;
    }
    if (!trimmedBody) {
      errors.body = 'Post body cannot be empty.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    setFormError(null);
    setSuccessMessage(null);
    setAuthRequired(false);

    try {
      if (mode === 'create') {
        const created = await createBlogPost(
          {
            title: trimmedTitle,
            body: trimmedBody,
            status,
            tags,
            ...(selectedItineraryId ? { itineraryId: selectedItineraryId } : {}),
          },
          pendingFiles,
        );
        setIsDirty(false);
        if (created.status === 'Published') {
          router.push(`/blog/${encodeURIComponent(created.id)}`);
        } else {
          router.push('/blog/mine');
        }
      } else if (initialPost) {
        await updateBlogPost(initialPost.id, {
          title: trimmedTitle,
          body: trimmedBody,
          tags,
          ...(selectedItineraryId ? { itineraryId: selectedItineraryId } : {}),
        });
        setIsDirty(false);
        setSuccessMessage('Post changes saved.');
      }
    } catch (error) {
      const code = getApiErrorStatus(error);
      if (code === 401 || code === 403) {
        setAuthRequired(true);
      } else {
        const serverFields = apiFieldErrors(error);
        const known: typeof fieldErrors = {
          title: serverFields.title,
          body: serverFields.body,
          tags: serverFields.tags,
          itineraryId: serverFields.itineraryId ?? serverFields.itinerary,
          status: serverFields.status,
        };
        const hasKnownFields = Object.values(known).some(Boolean);
        setFieldErrors(known);
        setImageError(serverFields.images ?? serverFields.files ?? null);
        setFormError(
          hasKnownFields
            ? null
            : extractApiErrorMessage(
                error,
                'Could not save post. Please check your inputs and try again.',
              ),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeletePost() {
    if (!initialPost || isDeleting) return;
    setIsDeleting(true);
    setFormError(null);
    try {
      await deleteBlogPost(initialPost.id);
      setIsDirty(false);
      router.push('/blog/mine');
    } catch (error) {
      setFormError(
        extractApiErrorMessage(error, 'Could not delete post.'),
      );
      setIsDeleting(false);
    }
  }

  const totalImageCount = existingImages.length + pendingFiles.length;

  return (
    <div className="py-10">
      <Container className="max-w-3xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (isDirty) {
                setConfirmDiscard(true);
              } else {
                router.push('/blog/mine');
              }
            }}
            className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            ← Back to My Posts
          </button>
          <StatusBadge status={status} />
        </div>

        <PageHeader
          title={mode === 'create' ? 'Write a Travel Blog Post' : 'Edit Blog Post'}
          description={
            mode === 'create'
              ? 'Save as a private draft or publish directly to the WAYORA community feed.'
              : 'Update your title, story, tags, images, or attached itinerary.'
          }
        />

        {confirmDiscard && (
          <div className="mb-6">
            <FeedbackMessage
              tone="info"
              title="Discard unsaved changes?"
              action={
                <>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setIsDirty(false);
                      router.push('/blog/mine');
                    }}
                  >
                    Discard and leave
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmDiscard(false)}
                  >
                    Keep editing
                  </Button>
                </>
              }
            >
              You have unsaved edits that will be lost if you leave this page.
            </FeedbackMessage>
          </div>
        )}

        {authRequired && (
          <div className="mb-6">
            <FeedbackMessage
              tone="error"
              title="Sign in required"
              action={
                <Link
                  href="/blog"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-surface px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                >
                  Return to blog
                </Link>
              }
            >
              Only authenticated registered users can create or edit blog posts.
            </FeedbackMessage>
          </div>
        )}

        {formError && (
          <div className="mb-6">
            <FeedbackMessage tone="error" title="Could not save post">
              {formError}
            </FeedbackMessage>
          </div>
        )}

        {successMessage && (
          <div className="mb-6">
            <FeedbackMessage tone="success" title={successMessage} />
          </div>
        )}

        <Card>
          <form onSubmit={handleSubmit} className="space-y-6">
            <TextField
              id="post-title"
              label="Title"
              placeholder="e.g. 5 Hidden Gems Along the Nile in Aswan"
              hint={`${title.trim().length}/${MAX_BLOG_TITLE_LENGTH} characters`}
              maxLength={MAX_BLOG_TITLE_LENGTH}
              value={title}
              error={fieldErrors.title}
              onChange={(e) => {
                setTitle(e.target.value);
                setFieldErrors((current) => ({ ...current, title: undefined }));
                setIsDirty(true);
              }}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="post-body"
                className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                Story body
              </label>
              <textarea
                id="post-body"
                rows={8}
                value={body}
                aria-invalid={fieldErrors.body ? true : undefined}
                aria-describedby={fieldErrors.body ? 'post-body-error' : undefined}
                onChange={(e) => {
                  setBody(e.target.value);
                  setFieldErrors((current) => ({ ...current, body: undefined }));
                  setIsDirty(true);
                }}
                placeholder="Write your travel experience, tips, and recommendations..."
                className="rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              {fieldErrors.body && (
                <p id="post-body-error" role="alert" className="text-xs text-red-700 dark:text-red-300">
                  {fieldErrors.body}
                </p>
              )}
            </div>

            {mode === 'create' && (
              <fieldset className="space-y-2" aria-invalid={fieldErrors.status ? true : undefined} aria-describedby={fieldErrors.status ? 'post-status-error' : undefined}>
                <legend className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Visibility
                </legend>
                <div className="flex flex-wrap gap-4">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
                    <input
                      type="radio"
                      name="post-status"
                      value="Draft"
                      checked={status === 'Draft'}
                      onChange={() => {
                        setStatus('Draft');
                        setFieldErrors((current) => ({ ...current, status: undefined }));
                        setIsDirty(true);
                      }}
                    />
                    <span>Draft (private — only visible in My Posts)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
                    <input
                      type="radio"
                      name="post-status"
                      value="Published"
                      checked={status === 'Published'}
                      onChange={() => {
                        setStatus('Published');
                        setFieldErrors((current) => ({ ...current, status: undefined }));
                        setIsDirty(true);
                      }}
                    />
                    <span>Published (publicly visible on the blog feed)</span>
                  </label>
                </div>
                {fieldErrors.status && <p id="post-status-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{fieldErrors.status}</p>}
              </fieldset>
            )}

            <div className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <TextField
                  id="post-tag-input"
                  label={`Tags (${tags.length}/${MAX_BLOG_TAGS})`}
                  placeholder="e.g. egypt"
                  hint="Lowercase, unique tags up to 30 characters each."
                  value={tagDraft}
                  error={tagError ?? fieldErrors.tags ?? undefined}
                  maxLength={30}
                  onChange={(e) => { setTagDraft(e.target.value); setFieldErrors((current) => ({ ...current, tags: undefined })); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                />
                <div className="sm:pb-5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={tags.length >= MAX_BLOG_TAGS}
                    onClick={handleAddTag}
                  >
                    Add tag
                  </Button>
                </div>
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                    >
                      #{tag}
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => handleRemoveTag(tag)}
                        className="text-zinc-500 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-zinc-100 pt-5 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Images ({totalImageCount}/{MAX_BLOG_IMAGES})
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Optional JPG or PNG images, up to 5 MB each.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  id="post-images-input"
                  type="file"
                  aria-invalid={imageError ? true : undefined}
                  aria-describedby={imageError ? 'post-images-error' : undefined}
                  accept="image/jpeg,image/png"
                  multiple
                  disabled={
                    totalImageCount >= MAX_BLOG_IMAGES || isUpdatingImages
                  }
                  onChange={handleFileSelect}
                  className="text-xs text-zinc-700 file:mr-3 file:rounded-lg file:border file:border-zinc-300 file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium hover:file:bg-zinc-50 dark:text-zinc-300 dark:file:border-zinc-700 dark:file:bg-zinc-900"
                />
              </div>

              {imageError && (
                <p id="post-images-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                  {imageError}
                </p>
              )}

              {existingImages.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-3">
                  {existingImages.map((image) => (
                    <div
                      key={image.assetId}
                      className="space-y-2 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700"
                    >
                      <Image
                        src={image.url}
                        alt="Attached blog media"
                        width={480}
                        height={288}
                        unoptimized
                        className="aspect-[5/3] w-full rounded-control object-cover"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        isLoading={isUpdatingImages}
                        onClick={() => handleRemoveExistingImage(image.assetId)}
                      >
                        Remove image
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {pendingFiles.length > 0 && (
                <ul className="space-y-2">
                  {pendingFiles.map((file, idx) => (
                    <li
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-700"
                    >
                      <span className="truncate font-medium text-zinc-700 dark:text-zinc-200">
                        {file.name} ({Math.round(file.size / 1024)} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePendingFile(idx)}
                        className="ml-3 font-medium text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {itineraries !== null && (
              <div className="space-y-2 border-t border-zinc-100 pt-5 dark:border-zinc-800">
                <div className="flex flex-wrap items-start gap-2">
                  <Combobox
                    id="post-itinerary-select"
                    label="Attach an itinerary (optional)"
                    hint="Link one of your itineraries. Only Public itineraries are shown to readers on published posts."
                    value={selectedItineraryId}
                    onChange={(value) => {
                      setSelectedItineraryId(value);
                      setFieldErrors((current) => ({ ...current, itineraryId: undefined }));
                      setIsDirty(true);
                    }}
                    error={fieldErrors.itineraryId}
                    placeholder="No itinerary attached"
                    searchPlaceholder="Search your itineraries"
                    options={itineraries.map((item) => ({ value: item.id, label: `${item.title} (${item.visibility})` }))}
                    emptyMessage={() => "No itineraries are available."}
                    className="min-w-0 flex-1"
                  />
                  {mode === 'edit' && selectedItineraryId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      isLoading={isAttachingItinerary}
                      onClick={handleAttachItineraryNow}
                    >
                      Attach now
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-5 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" isLoading={isSubmitting}>
                  {mode === 'create'
                    ? status === 'Published'
                      ? 'Publish post'
                      : 'Save draft'
                    : 'Save changes'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => {
                    if (isDirty) {
                      setConfirmDiscard(true);
                    } else {
                      router.push('/blog/mine');
                    }
                  }}
                >
                  Cancel
                </Button>
              </div>

              {mode === 'edit' && initialPost && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete post
                </Button>
              )}
            </div>
          </form>
        </Card>

        {confirmDelete && mode === 'edit' && initialPost && (
          <div className="mt-6">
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
              This will permanently remove &ldquo;{initialPost.title}&rdquo; from public feeds and your post list.
            </FeedbackMessage>
          </div>
        )}
      </Container>
    </div>
  );
}
