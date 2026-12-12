"use client";

import { useEffect, useState } from "react";
import { Card } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { PaginationControls } from "../blog/pagination-controls";
import { listHotelReviews } from "../../lib/api/hotels";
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
          {reviews.map((review) => (
            <li key={review.id} className="py-4">
              {review.authorName && <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.authorName}</p>}
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.rating} out of 5</p>
              <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{review.text}</p>
              {review.reply?.text && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Hotel reply: {review.reply.text}</p>}
              <div className="mt-3">
                <ReportableContentAction contentType="review" contentId={review.id} returnPath={`/hotels/${encodeURIComponent(hotelId)}`} />
              </div>
            </li>
          ))}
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
