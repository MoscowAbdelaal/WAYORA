import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { HotelReview, HotelReviewDocument } from '../hotels/schemas/hotel-review.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { CreateHotelReviewDto, HotelReviewReplyResponseDto, HotelReviewResponseDto, ReplyToHotelReviewDto, UpdateHotelReviewDto } from './dto/hotel-review.dto';
import { HotelReservationCompletionService } from './hotel-reservation-completion.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationDocument } from './schemas/hotel-reservation.schema';

/**
 * One rating and optional review for one completed reservation (HTL-23).
 * The hotel average is rewritten from every review inside the same transaction, so concurrent
 * changes serialize on the hotel document and the stored average matches the reviews.
 */
@Injectable()
export class HotelReviewService {
  constructor(
    @Optional() private readonly completion?: HotelReservationCompletionService,
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(HotelReview.name) private readonly reviews?: Model<HotelReview>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() private readonly resourceAccess?: ResourceAccessPolicy,
  ) {}

  async create(actor: AuthenticatedUser, reservationId: string, dto: CreateHotelReviewDto): Promise<HotelReviewResponseDto> {
    this.requireRegisteredUser(actor);
    this.assertRating(dto.rating);
    const text = this.reviewText(dto.text);
    const reservation = await this.ownedCompletedReservation(actor, reservationId);
    const reviews = this.requireReviews();
    const session = await reviews.db.startSession();
    let created: HotelReviewDocument | undefined;
    try {
      await session.withTransaction(async () => {
        created = undefined;
        const [review] = await reviews.create([{
          hotelId: reservation.hotelId,
          userId: new Types.ObjectId(actor.id),
          reservationId: reservation._id,
          rating: dto.rating,
          text,
        }], { session });
        created = review;
        await this.recalculate(reservation.hotelId, session);
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ConflictException('This reservation already has a review');
      throw error;
    } finally {
      await session.endSession();
    }
    if (!created) throw new ConflictException('This reservation already has a review');
    return toResponse(created);
  }

  async update(actor: AuthenticatedUser, reviewId: string, dto: UpdateHotelReviewDto): Promise<HotelReviewResponseDto> {
    this.requireRegisteredUser(actor);
    const changes = this.changes(dto);
    const review = await this.ownedReview(actor, reviewId);
    const reviews = this.requireReviews();
    const session = await reviews.db.startSession();
    let updated: HotelReviewDocument | null = null;
    try {
      await session.withTransaction(async () => {
        updated = null;
        updated = await reviews.findOneAndUpdate(
          { _id: review._id, userId: review.userId },
          { $set: changes },
          { session, returnDocument: 'after' },
        );
        if (!updated) return;
        await this.recalculate(review.hotelId, session);
      });
    } finally {
      await session.endSession();
    }
    if (!updated) throw new NotFoundException('Review not found');
    return toResponse(updated);
  }

  async remove(actor: AuthenticatedUser, reviewId: string): Promise<{ deleted: true }> {
    if (actor.role !== UserRole.RegisteredUser && actor.role !== UserRole.Administrator) {
      throw new ForbiddenException('Only the review owner or an administrator may delete a review');
    }
    const review = await this.visibleReview(actor, reviewId);
    const reviews = this.requireReviews();
    const session = await reviews.db.startSession();
    let deleted = false;
    try {
      await session.withTransaction(async () => {
        deleted = false;
        const removed = await reviews.findOneAndDelete({ _id: review._id }, { session });
        if (!removed) return;
        await this.recalculate(review.hotelId, session);
        deleted = true;
      });
    } finally {
      await session.endSession();
    }
    if (!deleted) throw new NotFoundException('Review not found');
    return { deleted: true };
  }

  /**
   * One reply from the hotel moderator assigned to the review's hotel (HTL-26).
   * The hotel comes from the stored review and the moderator's account, never from the request body.
   */
  async reply(actor: AuthenticatedUser, reviewId: string, dto: ReplyToHotelReviewDto): Promise<HotelReviewReplyResponseDto> {
    if (actor.role !== UserRole.HotelModerator) {
      throw new ForbiddenException('Hotel moderator access is required');
    }
    const text = this.replyText(dto.text);
    const review = await this.reviewById(reviewId);
    this.requireAccess().assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      review.hotelId.toString(),
    );
    const createdAt = new Date();
    const updated = await this.requireReviews().findOneAndUpdate(
      { _id: review._id, $or: [{ reply: { $exists: false } }, { reply: null }] },
      { $set: { reply: { text, moderatorId: new Types.ObjectId(actor.id), createdAt } } },
      { returnDocument: 'after' },
    ).exec();
    if (!updated?.reply) throw new ConflictException('This review already has a reply');
    return {
      reviewId: updated._id.toString(),
      text: updated.reply.text,
      createdAt: new Date(updated.reply.createdAt).toISOString(),
    };
  }

  private async ownedCompletedReservation(actor: AuthenticatedUser, reservationId: string): Promise<HotelReservationDocument> {
    const reservation = await this.ownedReservation(actor, reservationId);
    await this.requireCompletion().completeReservation(reservation._id);
    const current = await this.requireReservations().findById(reservation._id).exec();
    if (!current || current.status !== HotelReservationStatus.Completed) {
      throw new ConflictException('Only a completed reservation can be reviewed');
    }
    return current;
  }

  private async ownedReservation(actor: AuthenticatedUser, reservationId: string): Promise<HotelReservationDocument> {
    if (!Types.ObjectId.isValid(reservationId)) throw new NotFoundException('Reservation not found');
    const reservation = await this.requireReservations().findById(reservationId).exec();
    if (!reservation || reservation.userId.toString() !== actor.id) throw new NotFoundException('Reservation not found');
    return reservation;
  }

  private async ownedReview(actor: AuthenticatedUser, reviewId: string): Promise<HotelReviewDocument> {
    const review = await this.reviewById(reviewId);
    if (review.userId.toString() !== actor.id) throw new NotFoundException('Review not found');
    return review;
  }

  private async visibleReview(actor: AuthenticatedUser, reviewId: string): Promise<HotelReviewDocument> {
    const review = await this.reviewById(reviewId);
    if (actor.role !== UserRole.Administrator && review.userId.toString() !== actor.id) {
      throw new NotFoundException('Review not found');
    }
    return review;
  }

  private async reviewById(reviewId: string): Promise<HotelReviewDocument> {
    if (!Types.ObjectId.isValid(reviewId)) throw new NotFoundException('Review not found');
    const review = await this.requireReviews().findById(reviewId).exec();
    if (!review) throw new NotFoundException('Review not found');
    return review;
  }

  private async recalculate(hotelId: Types.ObjectId, session: ClientSession): Promise<void> {
    const [stats] = await this.requireReviews().aggregate<{ averageRating: number; reviewCount: number }>([
      { $match: { hotelId } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
    ]).session(session);
    const averageRating = stats ? Math.round(stats.averageRating * 10) / 10 : null;
    const reviewCount = stats?.reviewCount ?? 0;
    await this.requireHotels().updateOne({ _id: hotelId }, { $set: { averageRating, reviewCount } }, { session }).exec();
  }

  private changes(dto: UpdateHotelReviewDto): { rating?: number; text?: string } {
    const changes: { rating?: number; text?: string } = {};
    if (dto.rating !== undefined) {
      this.assertRating(dto.rating);
      changes.rating = dto.rating;
    }
    if (dto.text !== undefined) changes.text = this.reviewText(dto.text);
    if (changes.rating === undefined && changes.text === undefined) invalid('body', 'Provide a rating or a review');
    return changes;
  }

  private assertRating(rating: number): void {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) invalid('rating', 'rating must be a whole number from 1 to 5');
  }

  private reviewText(text: string | undefined): string {
    if (text === undefined) return '';
    if (text.length > 1000) invalid('text', 'A review can be at most 1000 characters');
    return text.trim();
  }

  private replyText(text: string | undefined): string {
    if (typeof text !== 'string' || text.length > 1000) {
      invalid('text', typeof text === 'string' ? 'A reply can be at most 1000 characters' : 'A reply is required');
    }
    const trimmed = text.trim();
    if (trimmed.length === 0) invalid('text', 'A reply is required');
    return trimmed;
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Hotel reviews are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId').exec();
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireAccess(): ResourceAccessPolicy {
    if (!this.resourceAccess) {
      throw new ServiceUnavailableException('Hotel reviews are unavailable because the database is not configured');
    }
    return this.resourceAccess;
  }

  private requireRegisteredUser(actor: AuthenticatedUser): void {
    if (actor.role !== UserRole.RegisteredUser) {
      throw new ForbiddenException('Only a registered user may review a reservation');
    }
  }

  private requireCompletion(): HotelReservationCompletionService {
    if (!this.completion) throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    return this.completion;
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    return this.reservations;
  }

  private requireReviews(): Model<HotelReview> {
    if (!this.reviews) throw new ServiceUnavailableException('Hotel reviews are unavailable because the database is not configured');
    return this.reviews;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel profiles are unavailable because the database is not configured');
    return this.hotels;
  }
}

function toResponse(review: HotelReviewDocument): HotelReviewResponseDto {
  return {
    id: review._id.toString(),
    reservationId: review.reservationId.toString(),
    hotelId: review.hotelId.toString(),
    rating: review.rating,
    text: review.text ?? '',
    createdAt: (review.get('createdAt') as Date).toISOString(),
    updatedAt: (review.get('updatedAt') as Date).toISOString(),
  };
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({ message: [message], errors: [{ field, messages: [message] }] });
}

function isDuplicateKey(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: number; cause?: { code?: number } };
  return candidate.code === 11000 || candidate.cause?.code === 11000;
}
