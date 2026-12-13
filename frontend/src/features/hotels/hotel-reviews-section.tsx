"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../components/auth/auth-provider";
import { Card } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { PaginationControls } from "../blog/pagination-controls";
import { listHotelReviews, replyToHotelReview } from "../../lib/api/hotels";
import { apiErrorText } from "../../lib/api/errors";
import type { HotelPublicReviewsPage, HotelReview } from "../../types/hotels";
import { ReportableContentAction } from "../reports/reportable-content-action";

const PAGE_SIZE = 10;

export function HotelReviewsSection({
  hotelId,
  ratingSummary,
  reviewCount,
  initialReviews,
}: {
  hotelId: string;
  ratingSummary: string;
  reviewCount: number;
  initialReviews: HotelReview[];
}) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<HotelPublicReviewsPage>();
  const [failure, setFailure] = useState("");
  const [loading, setLoading] = useState(true);
  const [replyOverrides, setReplyOverrides] = useState<Record<string, NonNullable<HotelReview["reply"]>>>({});
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyFailure, setReplyFailure] = useState("");
  const [replyConflict, setReplyConflict] = useState(false);
  const [replying, setReplying] = useState(false);
  const { user } = useAuth();
  const canReply = user?.role === "Hotel Moderator" && user.assignedProviderId === hotelId;

  useEffect(() => {
    const controller = new AbortController();
    void listHotelReviews(hotelId, page, PAGE_SIZE, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setData(result); },
      (error) => { if (!controller.signal.aborted) setFailure(apiErrorText(error, "Reviews could not be loaded.")); },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [hotelId, page, attempt]);

  function changePage(nextPage: number) {
    setFailure("");
    setLoading(true);
    setPage(nextPage);
  }

  function retry() {
    setFailure("");
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  async function submitReply(reviewId: string) {
    const text = replyText.trim();
    if (!text || text.length > 1000) return;
    setReplying(true);
    setReplyFailure("");
    try {
      const saved = await replyToHotelReview(reviewId, text);
      setReplyOverrides((current) => ({
        ...current,
        [reviewId]: { text: saved.text, createdAt: saved.createdAt },
      }));
      setReplyingTo(null);
      setReplyText("");
      setReplyConflict(false);
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      setReplyConflict(statusCode === 409);
      setReplyFailure(statusCode === 409
        ? "This review already has a reply. Refresh reviews to see the latest version."
        : statusCode === 403
          ? "You no longer have permission to reply to this review."
          : apiErrorText(error, "Your reply could not be saved. Try again."));
    } finally {
      setReplying(false);
    }
  }

  function refreshAfterReplyConflict() {
    setReplyFailure("");
    setReplyConflict(false);
    setReplyingTo(null);
    setReplyText("");
    retry();
  }

  const showingCurrentPage = data?.page === page;
  const reviews = showingCurrentPage ? data.items : page === 1 ? initialReviews : [];
  const total = data?.total ?? reviewCount;
  const totalPages = data?.totalPages ?? Math.ceil(reviewCount / PAGE_SIZE);

  return (
    <Card title="Reviews" subtitle={ratingSummary}>
      {failure && <FeedbackMessage tone="error" title="Reviews unavailable" action={<Button variant="outline" onClick={retry}>Try again</Button>}>{failure}</FeedbackMessage>}
      {loading && <p role="status">Loading reviews…</p>}
      {reviews.length > 0 ? (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {reviews.map((review) => {
            const reply = replyOverrides[review.id] ?? review.reply;
            return (
              <li key={review.id} className="py-4">
                {review.authorName && <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.authorName}</p>}
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.rating} out of 5</p>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{review.text}</p>
                {reply?.text && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Hotel reply: {reply.text}</p>}
                {canReply && !reply?.text && (replyingTo === review.id ? (
                  <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void submitReply(review.id); }}>
                    <label htmlFor={`hotel-review-reply-${review.id}`} className="block text-sm font-medium text-foreground">Your reply</label>
                    <textarea
                      id={`hotel-review-reply-${review.id}`}
                      value={replyText}
                      onChange={(event) => { setReplyText(event.target.value); setReplyFailure(""); setReplyConflict(false); }}
                      maxLength={1000}
                      rows={3}
                      required
                      aria-describedby={`hotel-review-reply-count-${review.id}`}
                      className="w-full rounded-control border border-line bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      placeholder="Write a helpful response"
                    />
                    <p id={`hotel-review-reply-count-${review.id}`} className="text-xs text-muted">{replyText.length}/1000 characters</p>
                    {replyFailure && <FeedbackMessage
                      tone="error"
                      title="Reply not sent"
                      action={replyConflict ? <Button variant="outline" onClick={refreshAfterReplyConflict}>Refresh reviews</Button> : undefined}
                    >{replyFailure}</FeedbackMessage>}
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={!replyText.trim() || replying} isLoading={replying}>Send reply</Button>
                      <Button variant="outline" disabled={replying} onClick={() => { setReplyingTo(null); setReplyText(""); setReplyFailure(""); setReplyConflict(false); }}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3">
                    <Button variant="outline" size="sm" onClick={() => { setReplyingTo(review.id); setReplyText(""); setReplyFailure(""); setReplyConflict(false); }}>Reply to review</Button>
                  </div>
                ))}
                <div className="mt-3">
                  <ReportableContentAction contentType="review" contentId={review.id} returnPath={`/hotels/${encodeURIComponent(hotelId)}`} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : !loading && total === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No reviews have been written yet.</p>
      ) : null}
      {totalPages > 1 && (
        <PaginationControls page={page} totalPages={totalPages} total={total} itemLabel="reviews" isLoading={loading} onPageChange={changePage} />
      )}
      {total > reviews.length && (!loading || showingCurrentPage) && (
        <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
          Showing {reviews.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{(page - 1) * PAGE_SIZE + reviews.length} of {total} reviews.
        </p>
      )}
    </Card>
  );
}
