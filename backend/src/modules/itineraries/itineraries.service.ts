import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createPaginatedResponse } from '../../common/pagination/pagination';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { SearchItinerariesQueryDto } from './dto/search-itineraries-query.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { Itinerary, ItineraryDocument, ItineraryVisibility } from './schemas/itinerary.schema';

@Injectable()
export class ItinerariesService {
  constructor(
    private readonly access: ResourceAccessPolicy,
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<Itinerary>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  async create(actor: AuthenticatedUser, input: CreateItineraryDto) {
    const dates = validateDates(input.startDate, input.endDate);
    const activities = input.activities ?? [];
    validateActivityDays(activities, dates.days);
    const itinerary = await this.requireItineraries().create({
      ownerId: new Types.ObjectId(actor.id), title: input.title.trim(), description: input.description.trim(),
      destinationCity: input.destinationCity.trim(), destinationCountry: input.destinationCountry.trim(),
      startDate: dates.start, endDate: dates.end, visibility: input.visibility ?? ItineraryVisibility.Private,
      activities: activities.map((activity) => ({ ...activity })), clonedFromId: null,
    });
    return toResponse(itinerary);
  }

  async searchPublic(query: SearchItinerariesQueryDto) {
    const model = this.requireItineraries();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const activeOwnerIds = await this.requireUsers().distinct('_id', { status: { $ne: AccountStatus.Deactivated } });
    const filter: Record<string, unknown> = { visibility: ItineraryVisibility.Public, ownerId: { $in: activeOwnerIds } };
    if (query.city) filter.destinationCity = new RegExp(escapeRegex(query.city), 'i');
    if (query.country) filter.destinationCountry = new RegExp(escapeRegex(query.country), 'i');
    if (query.q) {
      const term = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [{ title: term }, { description: term }, { destinationCity: term }, { destinationCountry: term }];
    }
    const [records, total] = await Promise.all([
      model.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean().exec(),
      model.countDocuments(filter).exec(),
    ]);
    return createPaginatedResponse('itineraries', records.map(toResponse), page, limit, total);
  }

  async findById(id: string, actor?: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Itinerary ID must be a valid MongoDB ObjectId');
    const itinerary = await this.requireItineraries().findById(id);
    if (!itinerary) throw new NotFoundException('Itinerary not found');
    if (itinerary.visibility !== ItineraryVisibility.Public) {
      if (!actor) throw new NotFoundException('Itinerary not found');
      this.access.assertPrivateItineraryAccess({ id: actor.id, role: actor.role }, itinerary.ownerId.toString());
    }
    await this.assertAuthorVisible(itinerary.ownerId.toString());
    return toResponse(itinerary);
  }

  async update(actor: AuthenticatedUser, id: string, input: UpdateItineraryDto) {
    const itinerary = await this.findOwnedItinerary(actor.id, id);
    const updates: Record<string, unknown> = {};
    for (const key of ['title', 'description', 'destinationCity', 'destinationCountry', 'visibility', 'activities'] as const) {
      const value = input[key];
      if (value !== undefined) updates[key] = value;
    }
    if (input.startDate !== undefined || input.endDate !== undefined) {
      const startDate = input.startDate ?? itinerary.startDate.toISOString();
      const endDate = input.endDate ?? itinerary.endDate.toISOString();
      const dates = validateDates(startDate, endDate);
      updates.startDate = dates.start;
      updates.endDate = dates.end;
      validateActivityDays((input.activities ?? itinerary.activities) as any[], dates.days);
    } else if (input.activities) {
      validateActivityDays(input.activities, dayCount(itinerary.startDate, itinerary.endDate));
    }
    if (!Object.keys(updates).length) throw new BadRequestException('Provide at least one itinerary field to update');
    const updated = await this.requireItineraries().findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true });
    if (!updated) throw new NotFoundException('Itinerary not found');
    return toResponse(updated);
  }

  async clonePublic(actor: AuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Itinerary ID must be a valid MongoDB ObjectId');
    const source = await this.requireItineraries().findOne({ _id: id, visibility: ItineraryVisibility.Public });
    if (!source) throw new NotFoundException('Public itinerary not found');
    await this.assertAuthorVisible(source.ownerId.toString());
    const cloned = await this.requireItineraries().create({
      ownerId: new Types.ObjectId(actor.id), title: `${source.title} (Copy)`, description: source.description,
      destinationCity: source.destinationCity, destinationCountry: source.destinationCountry,
      startDate: source.startDate, endDate: source.endDate, visibility: ItineraryVisibility.Private,
      activities: source.activities.map((activity) => ({ title: activity.title, description: activity.description, location: activity.location, dayNumber: activity.dayNumber, startTime: activity.startTime ?? null, durationMinutes: activity.durationMinutes ?? null })),
      clonedFromId: source._id,
    });
    return toResponse(cloned);
  }

  async listMine(actor: AuthenticatedUser) {
    const records = await this.requireItineraries().find({ ownerId: actor.id }).sort({ updatedAt: -1 }).lean().exec();
    return { itineraries: records.map(toResponse) };
  }

  private async findOwnedItinerary(userId: string, id: string): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Itinerary ID must be a valid MongoDB ObjectId');
    const itinerary = await this.requireItineraries().findById(id);
    if (!itinerary) throw new NotFoundException('Itinerary not found');
    this.access.assertPrivateItineraryAccess({ id: userId, role: UserRole.RegisteredUser }, itinerary.ownerId.toString());
    return itinerary;
  }

  private async assertAuthorVisible(ownerId: string) {
    const users = this.requireUsers();
    const author = await users.findById(ownerId).select('status').lean().exec();
    if (!author || author.status === AccountStatus.Deactivated) throw new NotFoundException('Itinerary not found');
  }


  private requireItineraries(): Model<Itinerary> {
    if (!this.itineraries) throw new ServiceUnavailableException('Itinerary service is unavailable because the database is not configured');
    return this.itineraries;
  }
  private requireUsers(): Model<User> {
    if (!this.users) throw new ServiceUnavailableException('Itinerary visibility is unavailable because the database is not configured');
    return this.users;
  }
}

function toResponse(item: ItineraryDocument | any) {
  return {
    id: item._id.toString(), ownerId: item.ownerId.toString(), title: item.title, description: item.description,
    destinationCity: item.destinationCity, destinationCountry: item.destinationCountry,
    startDate: new Date(item.startDate).toISOString(), endDate: new Date(item.endDate).toISOString(),
    visibility: item.visibility, activities: (item.activities ?? []).map((activity: any) => ({
      title: activity.title, description: activity.description ?? '', location: activity.location ?? '',
      dayNumber: activity.dayNumber, startTime: activity.startTime ?? null, durationMinutes: activity.durationMinutes ?? null,
    })), clonedFromId: item.clonedFromId?.toString() ?? null,
    createdAt: new Date(item.createdAt).toISOString(), updatedAt: new Date(item.updatedAt).toISOString(),
  };
}
function validateDates(startText: string, endText: string) {
  const start = new Date(startText); const end = new Date(endText);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) throw new BadRequestException('endDate must be on or after startDate');
  const days = dayCount(start, end);
  if (days > 60) throw new BadRequestException('An itinerary cannot exceed 60 calendar days');
  return { start, end, days };
}
function dayCount(start: Date, end: Date) { return Math.floor((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 86400000) + 1; }
function validateActivityDays(activities: Array<{ dayNumber: number }>, days: number) { if (activities.some((activity) => activity.dayNumber < 1 || activity.dayNumber > days)) throw new BadRequestException('Every activity dayNumber must fall within the itinerary date range'); }
function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
