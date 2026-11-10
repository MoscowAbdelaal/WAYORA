import {
  BadRequestException,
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

@Injectable()
export class ItinerariesService {
  constructor(
    @Optional()
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<ItineraryDocument> | undefined,
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
  ) {}

  private publicPipeline(id?: Types.ObjectId): PipelineStage[] {
    return [
      { $match: { visibility: 'Public', ...(id ? { _id: id } : {}) } },
      { $lookup: {
        from: 'users', let: { owner: '$ownerId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$owner'] }, status: { $ne: AccountStatus.Deactivated } } },
          { $project: { _id: 1, name: 1 } },
        ], as: 'author',
      } },
      { $unwind: '$author' },
      // Explicit public allowlist: never expose private account fields or future internal fields.
      { $project: { _id: 1, title: 1, countries: 1, startDate: 1, numberOfDays: 1,
        cityIds: 1, visibility: 1, createdAt: 1, updatedAt: 1, author: 1 } },
    ];
  }

  async searchPublic(query: ListItinerariesQueryDto) {
    const [result] = await this.requireItineraryModel().aggregate<{
      items: Itinerary[]; count: { total: number }[];
    }>([
      ...this.publicPipeline(),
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
    const [record] = await this.requireItineraryModel().aggregate<Itinerary>(this.publicPipeline(new Types.ObjectId(id))).exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    return (await this.resolveReferences([record]))[0];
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

  async detail(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary not found');
    const record = await this.requireItineraryModel().findOne({
      _id: new Types.ObjectId(id), ownerId: new Types.ObjectId(actor.id),
    }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    this.assertOwner(actor, record.ownerId.toString());
    return (await this.resolveReferences([record]))[0];
  }

  private async resolveReferences(records: Itinerary[]) {
    if (!records.length) return [];
    const codes = [...new Set(records.flatMap((record) => record.countries))];
    const cityIds = [...new Set(records.flatMap((record) => record.cityIds ?? []))];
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
    return records.map((record) => ({
      ...record,
      cityIds: record.cityIds ?? [],
      countries: record.countries.map((code) => countryMap.get(code)!),
      cities: (record.cityIds ?? []).map((id) => cityMap.get(id)!),
      numberOfDays: record.numberOfDays ?? 0,
      visibility: record.visibility ?? 'Private',
    }));
  }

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
