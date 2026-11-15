import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { Country } from '../common/reference/country.schema';
import { City } from '../common/reference/city.schema';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';
import { TransportCost, serializeTransportCost } from './schemas/transport-cost.schema';
import { CreateTransportCostDto, UpdateTransportCostDto } from './dto/transport-cost.dto';

@Injectable()
export class TransportCostsService {
  constructor(
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<ItineraryDocument>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  private model() {
    if (!this.itineraries) throw new ServiceUnavailableException('Itinerary persistence is unavailable');
    return this.itineraries;
  }
  private objectId(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Itinerary or transport entry not found');
    return new Types.ObjectId(id);
  }
  private async owned(id: string, actor: AuthenticatedUser, entry = false) {
    const record = await this.model().findOne({ ownerId: this.objectId(actor.id),
      ...(entry ? { 'transportCosts._id': this.objectId(id) } : { _id: this.objectId(id) }),
    }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary or transport entry not found');
    return record;
  }
  private day(record: Itinerary, id: Types.ObjectId) {
    if (!(record.days ?? []).some((day) => day._id.equals(id))) throw new BadRequestException('dayId must belong to this itinerary');
  }
  private async validateReferences(fromCityId: string, toCityId: string, currency: string) {
    if (!this.cities || !this.countries) throw new ServiceUnavailableException('Transport reference data is unavailable; run the reference seed');
    const cities = await this.cities.find({ city_id: { $in: [fromCityId, toCityId] } }).lean().exec();
    const map = new Map(cities.map((city) => [city.city_id, city]));
    if (!map.has(fromCityId) || !map.has(toCityId)) throw new BadRequestException('Cities must reference canonical seeded city_id values');
    const codes = [...new Set(cities.map((city) => city.country_code))];
    const countries = await this.countries.find({ code: { $in: codes } }).lean().exec();
    if (codes.some((code) => !countries.some((country) => country.code === code))) {
      throw new BadRequestException('Transport cities must reference valid seeded countries');
    }
    const currencies = (await this.countries.distinct('currency', { currency: { $type: 'string', $ne: '' } }))
      .filter((value): value is string => typeof value === 'string').map((value) => value.trim().toUpperCase());
    if (!currencies.length) throw new ServiceUnavailableException('Currency reference data is unavailable; run the reference seed');
    if (!currencies.includes(currency)) throw new BadRequestException('currency must match seeded Countries reference data');
  }
  private changes(input: UpdateTransportCostDto) {
    return { ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
      ...(input.amount !== undefined ? { amount: Types.Decimal128.fromString(String(input.amount)) } : {}),
      ...(input.dayId !== undefined ? { dayId: this.objectId(input.dayId) } : {}),
    };
  }
  private async write(record: Itinerary & { _id: Types.ObjectId }, actor: AuthenticatedUser, expression: object, condition: object) {
    const updated = await this.model().findOneAndUpdate({ _id: record._id, ownerId: this.objectId(actor.id), ...condition },
      [{ $set: { transportCosts: expression } }], { returnDocument: 'after', updatePipeline: true }).lean().exec();
    if (!updated) throw new ConflictException('Itinerary day or transport entry changed; reload and retry');
    return updated;
  }
  async list(id: string, actor: AuthenticatedUser) {
    const record = await this.owned(id, actor);
    return { items: (record.transportCosts ?? []).map(serializeTransportCost) };
  }
  async create(id: string, actor: AuthenticatedUser, input: CreateTransportCostDto) {
    const record = await this.owned(id, actor); const dayId = this.objectId(input.dayId); this.day(record, dayId);
    await this.validateReferences(input.fromCityId, input.toCityId, input.currency);
    const entry = { _id: new Types.ObjectId(), ...this.changes(input) };
    const updated = await this.write(record, actor, { $concatArrays: [{ $ifNull: ['$transportCosts', []] }, { $literal: [entry] }] }, { 'days._id': dayId });
    return serializeTransportCost(updated.transportCosts.find((item) => item._id.equals(entry._id))!);
  }
  async update(id: string, actor: AuthenticatedUser, input: UpdateTransportCostDto) {
    const record = await this.owned(id, actor, true); const entryId = this.objectId(id);
    const original = record.transportCosts.find((entry) => entry._id.equals(entryId))!;
    const changes = this.changes(input);
    if (!Object.keys(changes).length) throw new BadRequestException('Provide at least one transport field');
    const target = { ...original, ...changes } as TransportCost; this.day(record, target.dayId);
    await this.validateReferences(target.fromCityId, target.toCityId, target.currency);
    const updated = await this.write(record, actor, { $map: {
      input: '$transportCosts', as: 'entry', in: { $cond: [ { $eq: ['$$entry._id', entryId] },
        { $mergeObjects: ['$$entry', { $literal: changes }] }, '$$entry' ] },
    } }, { 'days._id': target.dayId, transportCosts: { $elemMatch: original } });
    return serializeTransportCost(updated.transportCosts.find((entry) => entry._id.equals(entryId))!);
  }
  async remove(id: string, actor: AuthenticatedUser) {
    const record = await this.owned(id, actor, true); const entryId = this.objectId(id);
    await this.write(record, actor, { $filter: { input: '$transportCosts', as: 'entry', cond: { $ne: ['$$entry._id', entryId] } } },
      { 'transportCosts._id': entryId });
    return { deleted: true };
  }
}
