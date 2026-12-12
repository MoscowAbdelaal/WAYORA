import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage, Types } from 'mongoose';
import { AccountStatus } from '../modules/auth/schemas/user.schema';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';
import { Country } from '../common/reference/country.schema';
import { City } from '../common/reference/city.schema';
import { ListItinerariesQueryDto } from './dto/list-itineraries-query.dto';
import { CreateItineraryDayDto, UpdateItineraryDayDto } from './dto/itinerary-day.dto';
import { deriveItineraryDays, MAX_ITINERARY_DAYS } from './itinerary-days';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';
import { ReorderItineraryDayDto } from './dto/reorder-itinerary-day.dto';
import { DeleteItineraryDayDto } from './dto/delete-itinerary-day.dto';
import { serializeItineraryActivity } from './schemas/itinerary-activity.schema';
import { serializeTransportCost } from './schemas/transport-cost.schema';
import { serializeBudgetEntry } from './schemas/budget-entry.schema';
import { SearchPublicItinerariesQueryDto } from './dto/search-public-itineraries-query.dto';
import { BudgetCalculatorService } from './budget-calculator.service';
import { Attraction } from '../common/reference/attraction.schema';
import { ItineraryBookingsService } from './itinerary-bookings.service';

@Injectable()
export class ItinerariesService {
  constructor(
    @Optional()
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<ItineraryDocument> | undefined,
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() private readonly cityGrouping: ItineraryCityGroupingService = new ItineraryCityGroupingService(),
    @Optional() @InjectModel(Attraction.name) private readonly attractions?: Model<Attraction>,
    @Optional() private readonly bookings?: ItineraryBookingsService,
  ) {}

  private publicPipeline(id?: Types.ObjectId, details = false): PipelineStage[] {
    return [
      { $match: { visibility: 'Public', deletedAt: null, isDeleted: { $ne: true }, isHidden: { $ne: true }, ...(id ? { _id: id } : {}) } },
      { $lookup: {
        from: 'users', let: { owner: '$ownerId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$owner'] }, status: { $ne: AccountStatus.Deactivated } } },
          { $project: { _id: 1, name: 1 } },
        ], as: 'author',
      } },
      { $unwind: '$author' },
      { $set: {
        numberOfDays: { $cond: [{ $isArray: '$days' }, { $size: '$days' }, { $ifNull: ['$numberOfDays', 0] }] },
        cityIds: { $cond: [{ $isArray: '$days' }, { $setUnion: [{ $map: { input: '$days', as: 'd', in: '$$d.cityId' } }, []] }, { $ifNull: ['$cityIds', []] }] },
      } },
      // Explicit public allowlist: never expose private account fields or future internal fields.
      { $project: { _id: 1, title: 1, countries: 1, startDate: 1, numberOfDays: 1,
        cityIds: 1, visibility: 1, createdAt: 1, updatedAt: 1, author: 1,
        ...(details ? { days: 1, transportCosts: 1, attribution: 1, ownerId: 1 } : {}) } },
    ];
  }

  async searchPublic(query: SearchPublicItinerariesQueryDto) {
    if (query.minDuration !== undefined && query.maxDuration !== undefined && query.minDuration > query.maxDuration) {
      throw new BadRequestException('minDuration cannot exceed maxDuration');
    }
    const filters: Record<string, unknown>[] = [];
    if (query.country) {
      if (!this.countries) throw new ServiceUnavailableException('Country reference data unavailable');
      if (!await this.countries.exists({ code: query.country })) throw new BadRequestException('country must reference a canonical country code');
      filters.push({ countries: query.country });
    }
    if (query.cityId) { await this.requireCity(query.cityId); filters.push({ cityIds: query.cityId }); }
    if (query.minDuration !== undefined || query.maxDuration !== undefined) {
      filters.push({ numberOfDays: { ...(query.minDuration !== undefined ? { $gte: query.minDuration } : {}),
        ...(query.maxDuration !== undefined ? { $lte: query.maxDuration } : {}) } });
    }
    if (query.keyword?.trim()) {
      if (!this.countries || !this.cities) throw new ServiceUnavailableException('Search reference data unavailable');
      const literal = query.keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(literal, 'i');
      const [countries, cities] = await Promise.all([
        this.countries.find({ name: regex }).select('code').lean().exec(),
        this.cities.find({ name: regex }).select('city_id').lean().exec(),
      ]);
      filters.push({ $or: [{ title: regex }, { countries: { $in: countries.map((c) => c.code) } },
        { cityIds: { $in: cities.map((c) => c.city_id) } }] });
    }
    const [result] = await this.requireItineraryModel().aggregate<{
      items: Itinerary[]; count: { total: number }[];
    }>([
      ...this.publicPipeline(),
      ...(filters.length ? [{ $match: { $and: filters } }] : []),
      { $facet: {
        items: [{ $sort: { updatedAt: -1, _id: -1 } }, { $skip: (query.page - 1) * query.limit }, { $limit: query.limit }],
        count: [{ $count: 'total' }],
      } },
    ]).exec();
    const total = result?.count[0]?.total ?? 0;
    return { items: await this.resolveReferences(result?.items ?? []), total,
      page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
  }

  async publicDetail(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary not found');
    const [record] = await this.requireItineraryModel().aggregate<Itinerary>(this.publicPipeline(new Types.ObjectId(id), true)).exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    return (await this.resolveReferences([record]))[0];
  }

  async clonePublic(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary not found');
    const [record] = await this.requireItineraryModel().aggregate<Itinerary & { _id: Types.ObjectId; author: { _id: Types.ObjectId; name: string } }>(
      this.publicPipeline(new Types.ObjectId(id), true)).exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    // Copy stable canonical references, never reference display data.
    const dayIds = new Map((record.days ?? []).map((day) => [day._id.toString(), new Types.ObjectId()]));
    const transportCosts = (record.transportCosts ?? []).map((t) => {
      const dayId = dayIds.get(t.dayId.toString());
      if (!dayId) throw new BadRequestException('Source transport references a missing day');
      return { _id: new Types.ObjectId(), dayId, mode: t.mode, fromCityId: t.fromCityId, toCityId: t.toCityId, amount: t.amount, currency: t.currency };
    });
    await this.resolveReferences([record]);
    for (const cityId of new Set([...(record.days ?? []).map((d) => d.cityId),
      ...(record.transportCosts ?? []).flatMap((t) => [t.fromCityId, t.toCityId])])) await this.requireCity(cityId);
    const days = [];
    for (const day of record.days ?? []) {
      const activities = [];
      for (const a of day.activities ?? []) {
        if (a.attractionId) {
          if (!this.attractions) throw new ServiceUnavailableException('Attraction reference data unavailable');
          if (!await this.attractions.exists({ attraction_id: a.attractionId, city_id: day.cityId })) {
            throw new BadRequestException('Source attraction must reference the day city');
          }
        }
        activities.push({ _id: new Types.ObjectId(), name: a.name, description: a.description,
          time: a.time, cost: a.cost, costCurrency: a.costCurrency, attractionId: a.attractionId });
      }
      days.push({ _id: dayIds.get(day._id.toString())!, cityId: day.cityId, notes: day.notes, activities,
        budgetEntries: (day.budgetEntries ?? []).map((b) => ({ _id: new Types.ObjectId(), category: b.category, amount: b.amount, currency: b.currency })) });
    }
    // One insert of the embedded graph; no partial clone across collections.
    const clone = await this.requireItineraryModel().create({ title: record.title, countries: record.countries,
      startDate: record.startDate, ownerId: new Types.ObjectId(actor.id), visibility: 'Private', days, transportCosts,
      numberOfDays: days.length, cityIds: [...new Set(days.map((day) => day.cityId))],
      attribution: { sourceItineraryId: record._id, authorId: record.author._id, authorName: record.author.name } });
    return this.detail(clone.id, actor);
  }

  async list(actor: AuthenticatedUser, query: ListItinerariesQueryDto) {
    const model = this.requireItineraryModel();
    const filter = { ownerId: new Types.ObjectId(actor.id) };
    const [records, total] = await Promise.all([
      model.find(filter).sort({ updatedAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit).limit(query.limit).lean().exec(),
      model.countDocuments(filter).exec(),
    ]);
    return {
      items: await this.resolveReferences(records), total,
      page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit),
    };
  }

  async detail(id: string, actor: AuthenticatedUser, includeBudget = false) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary not found');
    const record = await this.requireItineraryModel().findOne({
      _id: new Types.ObjectId(id), ownerId: new Types.ObjectId(actor.id),
    }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    this.assertOwner(actor, record.ownerId.toString());
    return (await this.resolveReferences([record], includeBudget))[0];
  }

  private async ownedRecord(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary not found');
    const record = await this.requireItineraryModel().findOne({
      _id: new Types.ObjectId(id), ownerId: new Types.ObjectId(actor.id),
    }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    this.assertOwner(actor, record.ownerId.toString());
    return record;
  }

  private async requireCity(cityId: string) {
    if (!this.cities || !this.countries) throw new ServiceUnavailableException('City reference data is unavailable; run the reference seed');
    const city = await this.cities.findOne({ city_id: cityId }).lean().exec();
    if (!city) throw new BadRequestException('cityId must reference a canonical seeded city_id');
    const country = await this.countries.findOne({ code: city.country_code }).lean().exec();
    if (!country) throw new BadRequestException('The selected city does not reference a valid seeded country');
  }

  async addDay(id: string, actor: AuthenticatedUser, input: CreateItineraryDayDto) {
    const record = await this.ownedRecord(id, actor);
    if ((record.days ?? []).length >= MAX_ITINERARY_DAYS) throw new BadRequestException('An itinerary cannot exceed 60 days');
    await this.requireCity(input.cityId);
    return this.writeDays(id, actor, {
      $concatArrays: [{ $ifNull: ['$days', []] }, { $literal: [{ _id: new Types.ObjectId(), cityId: input.cityId, notes: input.notes ?? '' }] }],
    }, { $expr: { $lt: [{ $size: { $ifNull: ['$days', []] } }, MAX_ITINERARY_DAYS] } });
  }

  async updateDay(id: string, dayId: string, actor: AuthenticatedUser, input: UpdateItineraryDayDto) {
    const record = await this.ownedRecord(id, actor);
    if (!Types.ObjectId.isValid(dayId) || !(record.days ?? []).some((day) => day._id.toString() === dayId)) {
      throw new NotFoundException('Itinerary day not found');
    }
    if (input.cityId === undefined && input.notes === undefined) throw new BadRequestException('Provide cityId or notes to update');
    if (input.cityId !== undefined) await this.requireCity(input.cityId);
    const day = record.days.find((item) => item._id.toString() === dayId)!;
    const cityChanged = input.cityId !== undefined && input.cityId !== day.cityId;
    if (cityChanged && day.activities?.some((activity) => activity.attractionId != null)) {
      throw new BadRequestException('Unlink attraction activities before changing the day city');
    }
    const changes = { ...(input.cityId !== undefined ? { cityId: input.cityId } : {}), ...(input.notes !== undefined ? { notes: input.notes } : {}) };
    return this.writeDays(id, actor, { $map: {
      input: '$days', as: 'day', in: { $cond: [
        { $eq: ['$$day._id', new Types.ObjectId(dayId)] },
        { $mergeObjects: ['$$day', { $literal: changes }] }, '$$day',
      ] },
    } }, cityChanged ? { days: { $elemMatch: { _id: new Types.ObjectId(dayId), cityId: day.cityId,
      activities: { $not: { $elemMatch: { attractionId: { $exists: true, $ne: null } } } },
    } } } : { 'days._id': new Types.ObjectId(dayId) });
  }

  async reorderDay(id: string, actor: AuthenticatedUser, input: ReorderItineraryDayDto) {
    const record = await this.ownedRecord(id, actor);
    if (!Types.ObjectId.isValid(input.dayId)) throw new NotFoundException('Itinerary day not found');
    const days = record.days ?? [];
    const dayId = new Types.ObjectId(input.dayId);
    const index = days.findIndex((day) => day._id.equals(dayId));
    if (index === -1) throw new NotFoundException('Itinerary day not found');
    if (!Number.isInteger(input.position) || input.position < 1 || input.position > days.length) {
      throw new BadRequestException('position must be an integer between 1 and the itinerary day count');
    }
    if (index === input.position - 1) return (await this.resolveReferences([record]))[0];
    const originalIds = days.map((day) => day._id);
    const reorderedIds = [...originalIds];
    reorderedIds.splice(index, 1);
    reorderedIds.splice(input.position - 1, 0, dayId);
    // Compare the sequence, but select current stored day objects so concurrent notes edits are not overwritten.
    return this.writeDays(id, actor, { $map: {
      input: { $literal: reorderedIds }, as: 'dayId', in: { $arrayElemAt: [
        { $filter: { input: '$days', as: 'day', cond: { $eq: ['$$day._id', '$$dayId'] } } }, 0,
      ] },
    } }, { $expr: { $eq: [
      { $map: { input: { $ifNull: ['$days', []] }, as: 'day', in: '$$day._id' } }, { $literal: originalIds },
    ] } }, 'Itinerary day order changed; reload and retry');
  }

  async deleteDay(id: string, dayId: string, actor: AuthenticatedUser, input: DeleteItineraryDayDto) {
    const record = await this.ownedRecord(id, actor);
    if (!Types.ObjectId.isValid(dayId) || !(record.days ?? []).some((day) => day._id.toString() === dayId)) {
      throw new NotFoundException('Itinerary day not found');
    }
    if (input?.confirm !== true) throw new BadRequestException('Explicit confirmation is required to delete a day');
    // Embedded day content is removed atomically; survivor IDs and order are preserved.
    // Embedded budgets/activities are removed with the day; transport references refresh below.
    return this.writeDays(id, actor, { $filter: {
      input: '$days', as: 'day', cond: { $ne: ['$$day._id', new Types.ObjectId(dayId)] },
    } }, { 'days._id': new Types.ObjectId(dayId) }, 'Itinerary changed; reload before confirming deletion again');
  }

  private async writeDays(id: string, actor: AuthenticatedUser, days: object, condition: object,
    conflictMessage = 'Itinerary changed or reached the day limit; reload and retry') {
    // Single-document atomic update: concurrent appends cannot bypass the 60-day bound.
    const result = await this.requireItineraryModel().findOneAndUpdate({
      _id: new Types.ObjectId(id), ownerId: new Types.ObjectId(actor.id), ...condition,
    }, [
      { $set: { days } },
      { $set: { numberOfDays: { $size: '$days' }, cityIds: { $setUnion: [{ $map: { input: '$days', as: 'day', in: '$$day.cityId' } }, []] },
        transportCosts: { $filter: { input: { $ifNull: ['$transportCosts', []] }, as: 'cost',
          cond: { $in: ['$$cost.dayId', { $map: { input: '$days', as: 'day', in: '$$day._id' } }] } } },
      } },
    ], { returnDocument: 'after', updatePipeline: true }).lean().exec();
    if (!result) throw new ConflictException(conflictMessage);
    return (await this.resolveReferences([result]))[0];
  }

  private async resolveReferences(records: Itinerary[], includeBudget = false) {
    if (!records.length) return [];
    const codes = [...new Set(records.flatMap((record) => record.countries))];
    const cityIds = [...new Set(records.flatMap((record) => record.days?.length ? record.days.map((day) => day.cityId) : record.cityIds ?? []))];
    if (!this.countries || (cityIds.length && !this.cities)) {
      throw new ServiceUnavailableException('Itinerary reference data is unavailable; run the reference seed');
    }
    const [countries, cities] = await Promise.all([
      this.countries.find({ code: { $in: codes } }, { _id: 0, code: 1, name: 1 }).lean().exec(),
      cityIds.length ? this.cities!.find({ city_id: { $in: cityIds } },
        { _id: 0, city_id: 1, name: 1, country_code: 1 }).lean().exec() : [],
    ]);
    const countryMap = new Map(countries.map((country) => [country.code, country]));
    const cityMap = new Map(cities.map((city) => [city.city_id, city]));
    if (codes.some((code) => !countryMap.has(code)) || cityIds.some((id) => !cityMap.has(id))) {
      throw new ServiceUnavailableException('Itinerary reference data is inconsistent; run the reference seed');
    }
    return Promise.all(records.map(async (record) => {
      const costs = await this.bookings?.costs(record) ?? [];
      const publicView = 'author' in record;
      const safeRecord = { ...record };
      if (publicView) Reflect.deleteProperty(safeRecord, 'ownerId');
      return {
        ...safeRecord,
        ...(record.ownerId && (publicView || includeBudget) ? { budget: new BudgetCalculatorService().summarize(record.startDate, record.days ?? [], record.transportCosts ?? [], costs) } : {}),
        transportCosts: (record.transportCosts ?? []).map(serializeTransportCost),
        cityIds: record.cityIds ?? [],
        countries: record.countries.map((code) => countryMap.get(code)!),
        cities: (record.cityIds ?? []).map((id) => cityMap.get(id)!),
        numberOfDays: record.numberOfDays ?? 0,
        visibility: record.visibility ?? 'Private',
        ...(record.days ? {
          numberOfDays: record.days.length,
          cityIds: [...new Set(record.days.map((day) => day.cityId))],
          cities: [...new Set(record.days.map((day) => day.cityId))].map((id) => cityMap.get(id)!),
        } : {}),
        days: deriveItineraryDays(record.startDate, record.days ?? []).map((day) => ({ ...day,
          ...(publicView ? { bookingLinks: undefined } : {}),
          budgetEntries: (day.budgetEntries ?? []).map(serializeBudgetEntry),
          activities: (day.activities ?? []).map(serializeItineraryActivity), city: cityMap.get(day.cityId)! })),
        cityGroups: this.cityGrouping.summarize(record.startDate, record.days ?? [], record.transportCosts ?? [], costs)
          .map((group) => ({ ...group, city: cityMap.get(group.cityId)! })),
      };
    }));
  }

  async create(
    actor: AuthenticatedUser,
    input: CreateItineraryDto,
  ): Promise<ItineraryDocument> {
    await this.validateCountries(input.countries);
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
    if (input.countries !== undefined) await this.validateCountries(input.countries);

    Object.assign(itinerary, input);
    return itinerary.save();
  }

  private async validateCountries(codes: string[]): Promise<void> {
    if (!this.countries) {
      throw new ServiceUnavailableException('Country reference data unavailable');
    }
    const uniqueCodes = [...new Set(codes)];
    const knownCountries = await this.countries
      .find({ code: { $in: uniqueCodes } })
      .lean()
      .exec();
    const knownCodes = new Set(knownCountries.map((country) => country.code));
    if (uniqueCodes.some((code) => !knownCodes.has(code))) {
      throw new BadRequestException('countries must reference canonical country codes');
    }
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
