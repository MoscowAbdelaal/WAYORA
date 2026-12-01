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
import { Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { sortTiers } from './cancellation-refund';
import { CancellationPolicyResponseDto } from './dto/cancellation-policy-response.dto';
import { CancellationPolicyDto } from './dto/cancellation-policy.dto';
import { Airline } from './schemas/airline.schema';
import { CancellationPolicy } from './schemas/cancellation-policy.schema';

/** Airline cancellation-policy configuration (FLT-09). Evaluation lives in cancellation-refund.ts. */
@Injectable()
export class AirlineCancellationPolicyService {
  private readonly activePolicySaves = new Set<string>();

  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  /** Replaces the airline's whole policy. Only the airline's own assigned moderator may do this. */
  async setPolicy(actor: AuthenticatedUser, airlineId: string, input: CancellationPolicyDto): Promise<CancellationPolicyResponseDto> {
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    if (this.activePolicySaves.has(airlineId)) {
      throw policyConflict();
    }

    this.activePolicySaves.add(airlineId);
    try {
      return await this.savePolicy(actor, airlineId, input);
    } finally {
      this.activePolicySaves.delete(airlineId);
    }
  }

  private async savePolicy(actor: AuthenticatedUser, airlineId: string, input: CancellationPolicyDto): Promise<CancellationPolicyResponseDto> {
    const airlines = this.requireAirlines();
    this.resourceAccess.assertAirlineModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedAirlineId(actor.id) },
      airlineId,
    );
    assertUniqueThresholds(input.tiers);

    const airline = await airlines.findById(airlineId).select('status cancellationPolicy');
    if (!airline) throw airlineNotFound();
    if ((airline.status ?? ProviderStatus.Active) !== ProviderStatus.Active) {
      throw new ForbiddenException('Your airline has been deactivated and cannot configure cancellation policies');
    }

    const currentVersion = airline.cancellationPolicy?.version ?? 0;
    const policy: CancellationPolicy = {
      tiers: sortTiers(input.tiers).map(({ daysBeforeDeparture, refundPercentage }) => ({ daysBeforeDeparture, refundPercentage })),
      version: currentVersion + 1,
      updatedAt: new Date(),
    };
    // Conditional on the version read above, so two concurrent saves cannot both claim the same version.
    const updated = await airlines.findOneAndUpdate(
      {
        _id: airline._id,
        ...(currentVersion === 0 ? { cancellationPolicy: null } : { 'cancellationPolicy.version': currentVersion }),
      },
      { $set: { cancellationPolicy: policy } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw new ConflictException('The cancellation policy was changed by another request; reload and try again');
    return toResponse(updated._id, updated.cancellationPolicy);
  }

  /** The airline's current policy (public, so it can be shown before booking). */
  async getPolicy(airlineId: string): Promise<CancellationPolicyResponseDto> {
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    const airline = await this.requireAirlines().findById(airlineId).select('cancellationPolicy');
    if (!airline) throw airlineNotFound();
    return toResponse(airline._id, airline.cancellationPolicy);
  }

  private async assignedAirlineId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Cancellation policies are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId');
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines) {
      throw new ServiceUnavailableException('Cancellation policies are unavailable because the database is not configured');
    }
    return this.airlines;
  }
}

export function toResponse(airlineId: Types.ObjectId, policy: CancellationPolicy | null | undefined): CancellationPolicyResponseDto {
  return {
    airlineId: airlineId.toString(),
    configured: Boolean(policy),
    version: policy?.version ?? 0,
    tiers: (policy?.tiers ?? []).map(({ daysBeforeDeparture, refundPercentage }) => ({ daysBeforeDeparture, refundPercentage })),
    updatedAt: policy?.updatedAt ? new Date(policy.updatedAt).toISOString() : null,
  };
}

/** Reports every repeated threshold with the index of the tier it duplicates; nothing is saved. */
function assertUniqueThresholds(tiers: { daysBeforeDeparture: number }[]): void {
  const firstIndex = new Map<number, number>();
  const errors: { field: string; messages: string[] }[] = [];
  tiers.forEach((tier, index) => {
    const seen = firstIndex.get(tier.daysBeforeDeparture);
    if (seen === undefined) {
      firstIndex.set(tier.daysBeforeDeparture, index);
      return;
    }
    errors.push({
      field: `tiers.${index}.daysBeforeDeparture`,
      messages: [`daysBeforeDeparture ${tier.daysBeforeDeparture} duplicates tiers.${seen}; thresholds must be unique`],
    });
  });
  if (errors.length > 0) {
    throw new BadRequestException({ message: errors.flatMap((error) => error.messages), errors });
  }
}

function airlineNotFound(): NotFoundException {
  return new NotFoundException('Airline not found');
}

function policyConflict(): ConflictException {
  return new ConflictException('The cancellation policy was changed by another request; reload and try again');
}
