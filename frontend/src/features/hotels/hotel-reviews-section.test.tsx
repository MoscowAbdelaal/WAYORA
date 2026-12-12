import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listHotelReviews } from "../../lib/api/hotels";
import { HotelReviewsSection } from "./hotel-reviews-section";

vi.mock("../../lib/api/hotels", () => ({ listHotelReviews: vi.fn() }));
vi.mock("../reports/reportable-content-action", () => ({ ReportableContentAction: () => null }));

const firstPage = {
  averageRating: 4.5,
  reviewCount: 12,
  items: [{ id: "newest", authorName: "Guest One", rating: 5, text: "Newest review", createdAt: "2026-12-02T00:00:00Z" }],
  total: 12,
  page: 1,
  limit: 10,
  totalPages: 2,
};

describe("HotelReviewsSection (HTL-24)", () => {
  beforeEach(() => {
    vi.mocked(listHotelReviews).mockReset();
    vi.mocked(listHotelReviews).mockResolvedValue(firstPage);
  });

  it("loads newest-first pages and exposes pagination", async () => {
    vi.mocked(listHotelReviews).mockResolvedValueOnce(firstPage).mockResolvedValueOnce({
      ...firstPage,
      items: [{ id: "older", authorName: "Guest Two", rating: 4, text: "Older review", createdAt: "2026-11-02T00:00:00Z" }],
      page: 2,
    });
    render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="4.5 out of 5 from 12 reviews" reviewCount={12} initialReviews={[]} />);

    expect(await screen.findByText("Newest review")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Pagination for reviews" })).toHaveTextContent("Page 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Older review")).toBeInTheDocument();
    expect(screen.queryByText("Newest review")).not.toBeInTheDocument();
    expect(listHotelReviews).toHaveBeenLastCalledWith("hotel-1", 2, 10, expect.any(AbortSignal));
  });

  it("shows a clear empty state and an error recovery message", async () => {
    vi.mocked(listHotelReviews).mockResolvedValueOnce({ ...firstPage, items: [], reviewCount: 0, total: 0, totalPages: 0 });
    const { rerender } = render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="No ratings yet" reviewCount={0} initialReviews={[]} />);
    expect(await screen.findByText("No reviews have been written yet.")).toBeInTheDocument();

    vi.mocked(listHotelReviews).mockRejectedValueOnce({ statusCode: 503, message: "Reviews unavailable" });
    rerender(<HotelReviewsSection hotelId="hotel-2" ratingSummary="No ratings yet" reviewCount={0} initialReviews={[]} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Reviews unavailable");
  });
});
