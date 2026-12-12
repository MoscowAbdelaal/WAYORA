import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listHotelReviews, replyToHotelReview } from "../../lib/api/hotels";
import { HotelReviewsSection } from "./hotel-reviews-section";

const authState = vi.hoisted(() => ({ user: null as null | { role: string; assignedProviderId?: string | null } }));

vi.mock("../../components/auth/auth-provider", () => ({ useAuth: () => authState }));
vi.mock("../../lib/api/hotels", () => ({ listHotelReviews: vi.fn(), replyToHotelReview: vi.fn() }));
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
    authState.user = null;
    vi.mocked(listHotelReviews).mockReset();
    vi.mocked(listHotelReviews).mockResolvedValue(firstPage);
    vi.mocked(replyToHotelReview).mockReset();
    vi.mocked(replyToHotelReview).mockResolvedValue({ reviewId: "newest", text: "Thank you for your feedback", createdAt: "2026-12-03T00:00:00Z" });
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

  it("lets only the assigned hotel moderator reply once and shows the saved reply", async () => {
    authState.user = { role: "Hotel Moderator", assignedProviderId: "hotel-1" };
    render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="5 out of 5" reviewCount={1} initialReviews={firstPage.items} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reply to review" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "  Thank you for your feedback  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    expect(await screen.findByText("Hotel reply: Thank you for your feedback")).toBeInTheDocument();
    expect(replyToHotelReview).toHaveBeenCalledWith("newest", "Thank you for your feedback");
    expect(screen.queryByRole("button", { name: "Reply to review" })).not.toBeInTheDocument();
  });

  it("does not show the reply action to guests or moderators assigned to another hotel", async () => {
    const { rerender } = render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="5 out of 5" reviewCount={1} initialReviews={firstPage.items} />);
    await screen.findByText("Newest review");
    expect(screen.queryByRole("button", { name: "Reply to review" })).not.toBeInTheDocument();

    authState.user = { role: "Hotel Moderator", assignedProviderId: "hotel-2" };
    rerender(<HotelReviewsSection hotelId="hotel-1" ratingSummary="5 out of 5" reviewCount={1} initialReviews={firstPage.items} />);
    expect(screen.queryByRole("button", { name: "Reply to review" })).not.toBeInTheDocument();
  });

  it("shows an existing reply without offering a second reply action", async () => {
    authState.user = { role: "Hotel Moderator", assignedProviderId: "hotel-1" };
    const answeredReview = {
      ...firstPage.items[0],
      reply: { text: "We appreciate your feedback", createdAt: "2026-12-03T00:00:00Z" },
    };
    vi.mocked(listHotelReviews).mockResolvedValueOnce({ ...firstPage, items: [answeredReview] });
    render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="5 out of 5" reviewCount={1} initialReviews={[answeredReview]} />);

    expect(await screen.findByText("Hotel reply: We appreciate your feedback")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reply to review" })).not.toBeInTheDocument();
  });

  it("shows the backend conflict when a review was already answered elsewhere", async () => {
    authState.user = { role: "Hotel Moderator", assignedProviderId: "hotel-1" };
    vi.mocked(replyToHotelReview).mockRejectedValueOnce({ statusCode: 409, message: "This review already has a reply" });
    vi.mocked(listHotelReviews)
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce({ ...firstPage, items: [{ ...firstPage.items[0], reply: { text: "Existing response", createdAt: "2026-12-03T00:00:00Z" } }] });
    render(<HotelReviewsSection hotelId="hotel-1" ratingSummary="5 out of 5" reviewCount={1} initialReviews={firstPage.items} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reply to review" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "A response" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    fireEvent.click(await screen.findByRole("button", { name: "Refresh reviews" }));
    expect(await screen.findByText("Hotel reply: Existing response")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reply to review" })).not.toBeInTheDocument();
  });
});
