import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';

@Injectable()
export class ItinerariesService {
  constructor(
    @Optional()
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<ItineraryDocument> | undefined,
    private readonly resourceAccess: ResourceAccessPolicy,
  ) {}

  async create(
    actor: AuthenticatedUser,
    input: CreateItineraryDto,
  ): Promise<ItineraryDocument> {
    return this.requireItineraryModel().create({
      ...input,
      ownerId: new Types.ObjectId(actor.id),
    });
  }

  async update(
    id: string,
    actor: AuthenticatedUser,
    input: UpdateItineraryDto,
  ): Promise<ItineraryDocument> {
    if (Object.keys(input).length === 0) {
      throw new BadRequestException(
        'Provide at least one itinerary field to update',
      );
    }

    const itinerary = await this.findById(id);
    this.assertOwner(actor, itinerary.ownerId.toString());

    Object.assign(itinerary, input);
    return itinerary.save();
  }

  async remove(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<{ deleted: true }> {
    const itinerary = await this.findById(id);
    this.assertOwner(actor, itinerary.ownerId.toString());

    await this.requireItineraryModel().findByIdAndDelete(itinerary._id).exec();
    return { deleted: true };
  }

  private async findById(id: string): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Itinerary not found');

    const itinerary = await this.requireItineraryModel().findById(id).exec();
    if (!itinerary) throw new NotFoundException('Itinerary not found');
    return itinerary;
  }

  private assertOwner(actor: AuthenticatedUser, ownerId: string): void {
    this.resourceAccess.assertPrivateItineraryAccess(
      { id: actor.id, role: actor.role },
      ownerId,
    );
  }

  private requireItineraryModel(): Model<ItineraryDocument> {
    if (!this.itineraryModel) {
      throw new ServiceUnavailableException(
        'Itineraries are unavailable because the database is not configured',
      );
    }
    return this.itineraryModel;
  }
}
