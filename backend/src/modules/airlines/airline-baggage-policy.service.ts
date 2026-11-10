import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { AirlineBaggagePolicyResponseDto } from './dto/baggage-policy-response.dto';
import { BaggagePolicyDto } from './dto/baggage-policy.dto';
import { Airline } from './schemas/airline.schema';
import { ExtraBaggagePolicy } from './schemas/extra-baggage-policy.schema';

/** The airline-wide extra-baggage default (FLT-08). Cabin overrides live in FlightBaggageService. */
@Injectable()
export class AirlineBaggagePolicyService {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() private readonly platformCurrency?: PlatformCurrencyService,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  /** Replaces the airline's default policy. Only the airline's own assigned moderator may do this. */
  async setDefault(actor: AuthenticatedUser, airlineId: string, input: BaggagePolicyDto): Promise<AirlineBaggagePolicyResponseDto> {
    const airlines = this.requireAirlines();
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    this.resourceAccess.assertAirlineModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedAirlineId(actor.id) },
      airlineId,
    );
    const airline = await airlines.findById(airlineId).select('status');
    if (!airline) throw airlineNotFound();
    if ((airline.status ?? ProviderStatus.Active) !== ProviderStatus.Active) {
      throw new ForbiddenException('Your airline has been deactivated and cannot configure baggage rules');
    }

    const policy: ExtraBaggagePolicy = {
      extraBagPrice: input.extraBagPrice,
      currency: await this.requireCurrency().getCurrency(),
      maxExtraBagsPerPassenger: input.maxExtraBagsPerPassenger,
    };
    const updated = await airlines.findByIdAndUpdate(
      airline._id,
      { $set: { baggagePolicy: policy } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw airlineNotFound();
    return this.toResponse(updated._id, updated.baggagePolicy);
  }

  /** Returns the airline's default policy (public, like the airline profile). */
  async getDefault(airlineId: string): Promise<AirlineBaggagePolicyResponseDto> {
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    const airline = await this.requireAirlines().findById(airlineId).select('baggagePolicy');
    if (!airline) throw airlineNotFound();
    return this.toResponse(airline._id, airline.baggagePolicy);
  }

  private async toResponse(airlineId: Types.ObjectId, policy: ExtraBaggagePolicy | null | undefined) {
    if (!policy) {
      return { airlineId: airlineId.toString(), configured: false, extraBagPrice: null, currency: null, maxExtraBagsPerPassenger: null };
    }
    await this.requireCurrency().assertConfigured(policy.currency);
    return {
      airlineId: airlineId.toString(),
      configured: true,
      extraBagPrice: policy.extraBagPrice,
      currency: policy.currency,
      maxExtraBagsPerPassenger: policy.maxExtraBagsPerPassenger,
    };
  }

  private async assignedAirlineId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Baggage policies are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId');
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireCurrency(): PlatformCurrencyService {
    if (!this.platformCurrency) {
      throw new ServiceUnavailableException('Baggage policies are unavailable because the platform currency is not configured');
    }
    return this.platformCurrency;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines) {
      throw new ServiceUnavailableException('Baggage policies are unavailable because the database is not configured');
    }
    return this.airlines;
  }
}

function airlineNotFound(): NotFoundException {
  return new NotFoundException('Airline not found');
}
