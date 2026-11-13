import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { Attraction } from '../common/reference/attraction.schema';
import { Itinerary, ItineraryDay, ItineraryDocument } from './schemas/itinerary.schema';
import { CreateItineraryActivityDto, UpdateItineraryActivityDto } from './dto/itinerary-activity.dto';
import { serializeItineraryActivity } from './schemas/itinerary-activity.schema';

@Injectable()
export class ItineraryActivitiesService {
  constructor(
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<ItineraryDocument>,
    @Optional() @InjectModel(Attraction.name) private readonly attractions?: Model<Attraction>,
  ) {}

  private model() {
    if (!this.itineraries) throw new ServiceUnavailableException('Itinerary persistence is unavailable');
    return this.itineraries;
  }

  private objectId(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Activity or itinerary day not found');
    return new Types.ObjectId(id);
  }

  private async validateAttraction(attractionId: string | null | undefined, cityId: string) {
    if (attractionId == null) return;
    if (!this.attractions) throw new ServiceUnavailableException('Attraction reference data is unavailable; run the reference seed');
    const attraction = await this.attractions.findOne({ attraction_id: attractionId }).lean().exec();
    if (!attraction || attraction.city_id !== cityId) {
      throw new BadRequestException('attractionId must reference a canonical attraction in the itinerary day city');
    }
  }

  private changes(input: UpdateItineraryActivityDto) {
    const supplied = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
    return { ...supplied, ...(input.cost !== undefined ? {
      cost: input.cost === null ? null : Types.Decimal128.fromString(String(input.cost)),
    } : {}) };
  }

  private async ownedActivity(id: string, actor: AuthenticatedUser) {
    const activityId = this.objectId(id);
    const record = await this.model().findOne({ ownerId: this.objectId(actor.id), 'days.activities._id': activityId }).lean().exec();
    const day = record?.days.find((item) => item.activities?.some((activity) => activity._id.equals(activityId)));
    if (!record || !day) throw new NotFoundException('Activity not found');
    return { record, day, activityId, activity: day.activities.find((item) => item._id.equals(activityId))! };
  }

  private async write(recordId: Types.ObjectId, day: ItineraryDay, actor: AuthenticatedUser, activities: object, activityId?: Types.ObjectId) {
    // Match city as well as owner/day: concurrent city edits cannot invalidate a checked attraction link.
    const record = await this.model().findOneAndUpdate({
      _id: recordId, ownerId: this.objectId(actor.id), days: { $elemMatch: {
        _id: day._id, cityId: day.cityId, ...(activityId ? { 'activities._id': activityId } : {}),
      } },
    }, [{ $set: { days: { $map: { input: '$days', as: 'day', in: { $cond: [
      { $eq: ['$$day._id', day._id] }, { $mergeObjects: ['$$day', { activities }] }, '$$day',
    ] } } } } }], { returnDocument: 'after', updatePipeline: true }).lean().exec();
    if (!record) throw new ConflictException('Itinerary day changed; reload and retry');
    return record.days.find((item) => item._id.equals(day._id))!;
  }

  async create(id: string, dayId: string, actor: AuthenticatedUser, input: CreateItineraryActivityDto) {
    const targetDayId = this.objectId(dayId);
    const record = await this.model().findOne({ _id: this.objectId(id), ownerId: this.objectId(actor.id), 'days._id': targetDayId }).lean().exec();
    const day = record?.days.find((item) => item._id.equals(targetDayId));
    if (!record || !day) throw new NotFoundException('Itinerary day not found');
    await this.validateAttraction(input.attractionId, day.cityId);
    const activity = { _id: new Types.ObjectId(), description: '', ...this.changes(input) };
    const updated = await this.write(record._id, day, actor, { $concatArrays: [
      { $ifNull: ['$$day.activities', []] }, { $literal: [activity] },
    ] });
    return serializeItineraryActivity(updated.activities.find((item) => item._id.equals(activity._id))!);
  }

  async update(id: string, actor: AuthenticatedUser, input: UpdateItineraryActivityDto) {
    const { record, day, activityId, activity } = await this.ownedActivity(id, actor);
    if (!Object.keys(this.changes(input)).length) throw new BadRequestException('Provide at least one activity field');
    await this.validateAttraction(input.attractionId === undefined ? activity.attractionId : input.attractionId, day.cityId);
    const updated = await this.write(record._id, day, actor, { $map: {
      input: { $ifNull: ['$$day.activities', []] }, as: 'activity', in: { $cond: [
        { $eq: ['$$activity._id', activityId] }, { $mergeObjects: ['$$activity', { $literal: this.changes(input) }] }, '$$activity',
      ] },
    } }, activityId);
    return serializeItineraryActivity(updated.activities.find((item) => item._id.equals(activityId))!);
  }

  async remove(id: string, actor: AuthenticatedUser) {
    const { record, day, activityId } = await this.ownedActivity(id, actor);
    await this.write(record._id, day, actor, { $filter: {
      input: { $ifNull: ['$$day.activities', []] }, as: 'activity', cond: { $ne: ['$$activity._id', activityId] },
    } }, activityId);
    return { deleted: true };
  }
}
