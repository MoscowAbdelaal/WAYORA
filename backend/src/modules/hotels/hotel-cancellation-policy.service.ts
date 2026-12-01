import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { HotelCancellationPolicyViewDto, HotelCancellationRefundDto, HotelCancellationTierDto } from './dto/hotel-cancellation-policy.dto';
import { evaluateHotelCancellationRefund, sortHotelCancellationTiers } from './hotel-cancellation-refund';
import { Hotel, HotelCancellationPolicy } from './schemas/hotel.schema';

/** Hotel cancellation tiers (HTL-10). Refund selection lives in hotel-cancellation-refund.ts. */
@Injectable()
export class HotelCancellationPolicyService {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  /** Replaces the hotel's cancellation tiers. Times are left unchanged. */
  async replacePolicy(
    actor: AuthenticatedUser,
    hotelId: string,
    tiers: HotelCancellationTierDto[],
  ): Promise<HotelCancellationPolicyViewDto> {
    const hotels = this.requireHotels();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    assertTiers(tiers);
    const hotel = await hotels.findById(hotelId).select('cancellationPolicy');
    if (!hotel) throw hotelNotFound();

    const currentVersion = hotel.cancellationPolicy?.version ?? 0;
    const policy: HotelCancellationPolicy = {
      version: currentVersion + 1,
      tiers: sortHotelCancellationTiers(tiers).map((tier) => ({
        daysBeforeCheckIn: tier.daysBeforeCheckIn,
        refundPercentage: tier.refundPercentage,
      })),
    };
    const updated = await hotels.findOneAndUpdate(
      {
        _id: hotel._id,
        ...(currentVersion === 0 ? { cancellationPolicy: null } : { 'cancellationPolicy.version': currentVersion }),
      },
      { $set: { cancellationPolicy: policy } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      throw new ConflictException('The cancellation policy was changed by another request; reload and try again');
    }
    return toPolicyView(updated.cancellationPolicy);
  }

  async readPolicy(hotelId: string): Promise<HotelCancellationPolicyViewDto> {
    const hotel = await this.requireHotel(hotelId);
    return toPolicyView(hotel.cancellationPolicy);
  }

  /**
   * Refund percentage for a reservation cancellation. Does not call Stripe.
   * `daysRemaining` is the whole number of days before check-in supplied by the reservation workflow.
   */
  async refundFor(hotelId: string, daysRemaining: number): Promise<HotelCancellationRefundDto> {
    if (!Number.isInteger(daysRemaining)) invalid('daysRemaining', 'daysRemaining must be a whole number');
    const hotel = await this.requireHotel(hotelId);
    const tiers = (hotel.cancellationPolicy?.tiers ?? []).map((tier) => ({
      daysBeforeCheckIn: tier.daysBeforeCheckIn,
      refundPercentage: tier.refundPercentage,
    }));
    return evaluateHotelCancellationRefund(tiers, daysRemaining);
  }

  private async requireHotel(hotelId: string): Promise<Hotel & { _id: Types.ObjectId }> {
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    const hotel = await this.requireHotels().findById(hotelId).select('cancellationPolicy');
    if (!hotel) throw hotelNotFound();
    return hotel as Hotel & { _id: Types.ObjectId };
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Hotel cancellation policies are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId');
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) {
      throw new ServiceUnavailableException('Hotel cancellation policies are unavailable because the database is not configured');
    }
    return this.hotels;
  }
}

export function toPolicyView(policy: HotelCancellationPolicy | null | undefined): HotelCancellationPolicyViewDto {
  return {
    configured: Boolean(policy),
    version: policy?.version ?? 0,
    tiers: (policy?.tiers ?? []).map((tier) => ({
      daysBeforeCheckIn: tier.daysBeforeCheckIn,
      refundPercentage: tier.refundPercentage,
    })),
  };
}

function assertTiers(tiers: HotelCancellationTierDto[]): void {
  const errors: { field: string; messages: string[] }[] = [];
  const firstIndex = new Map<number, number>();
  tiers.forEach((tier, index) => {
    if (!Number.isInteger(tier.daysBeforeCheckIn) || tier.daysBeforeCheckIn < 0) {
      errors.push({
        field: `tiers.${index}.daysBeforeCheckIn`,
        messages: ['daysBeforeCheckIn must be a whole number of at least 0'],
      });
    }
    if (!Number.isFinite(tier.refundPercentage) || tier.refundPercentage < 0 || tier.refundPercentage > 100) {
      errors.push({
        field: `tiers.${index}.refundPercentage`,
        messages: ['refundPercentage must be from 0 to 100 inclusive'],
      });
    }
    if (!Number.isInteger(tier.daysBeforeCheckIn)) return;
    const seen = firstIndex.get(tier.daysBeforeCheckIn);
    if (seen === undefined) {
      firstIndex.set(tier.daysBeforeCheckIn, index);
      return;
    }
    errors.push({
      field: `tiers.${index}.daysBeforeCheckIn`,
      messages: [`daysBeforeCheckIn ${tier.daysBeforeCheckIn} duplicates tiers.${seen}; thresholds must be unique`],
    });
  });
  if (errors.length > 0) {
    throw new BadRequestException({ message: errors.flatMap((error) => error.messages), errors });
  }
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({ message: [message], errors: [{ field, messages: [message] }] });
}

function hotelNotFound(): NotFoundException {
  return new NotFoundException('Hotel not found');
}
