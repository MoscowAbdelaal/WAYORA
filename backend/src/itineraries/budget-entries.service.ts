import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Country } from '../common/reference/country.schema';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';
import { CreateBudgetEntryDto, UpdateBudgetEntryDto } from './dto/budget-entry.dto';
import { serializeBudgetEntry } from './schemas/budget-entry.schema';
import { BudgetCalculatorService } from './budget-calculator.service';
import { ItineraryBookingsService } from './itinerary-bookings.service';

@Injectable()
export class BudgetEntriesService {
  constructor(
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<ItineraryDocument>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
    @Optional() private readonly calculator: BudgetCalculatorService = new BudgetCalculatorService(),
    @Optional() private readonly bookings?: ItineraryBookingsService,
  ) {}
  private model() {
    if (!this.itineraries) throw new ServiceUnavailableException('Budget persistence is unavailable');
    return this.itineraries;
  }
  private id(value: string) {
    if (!Types.ObjectId.isValid(value)) throw new NotFoundException('Itinerary/day/budget not found');
    return new Types.ObjectId(value);
  }
  private async owned(value: string, actor: AuthenticatedUser, entry = false) {
    const record = await this.model().findOne({ ownerId: this.id(actor.id),
      ...(entry ? { 'days.budgetEntries._id': this.id(value) } : { _id: this.id(value) }),
    }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary/day/budget not found');
    return record;
  }
  private async currency(value: string) {
    if (!this.countries) throw new ServiceUnavailableException('Currency reference data is unavailable');
    const currencies = (await this.countries.distinct('currency', { currency: { $type: 'string', $ne: '' } }))
      .filter((item): item is string => typeof item === 'string').map((item) => item.trim().toUpperCase());
    if (!currencies.length) throw new ServiceUnavailableException('Seed currency reference data first');
    if (!currencies.includes(value)) throw new BadRequestException('currency must match seeded Countries reference data');
  }
  private changes(input: UpdateBudgetEntryDto) {
    return { ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
      ...(input.amount !== undefined ? { amount: Types.Decimal128.fromString(String(input.amount)) } : {}) };
  }
  private async write(recordId: Types.ObjectId, dayId: Types.ObjectId, actor: AuthenticatedUser, expression: object, entry?: object) {
    const record = await this.model().findOneAndUpdate({ _id: recordId, ownerId: this.id(actor.id),
      days: { $elemMatch: { _id: dayId, ...(entry ? { budgetEntries: { $elemMatch: entry } } : {}) } },
    }, [{ $set: { days: { $map: { input: '$days', as: 'day', in: { $cond: [
      { $eq: ['$$day._id', dayId] }, { $mergeObjects: ['$$day', { budgetEntries: expression }] }, '$$day',
    ] } } } } }], { returnDocument: 'after', updatePipeline: true }).lean().exec();
    if (!record) throw new ConflictException('Day or budget changed; reload and retry');
    return record.days.find((day) => day._id.equals(dayId))!;
  }
  async create(value: string, dayValue: string, actor: AuthenticatedUser, input: CreateBudgetEntryDto) {
    const record = await this.owned(value, actor), dayId = this.id(dayValue);
    if (!(record.days ?? []).some((day) => day._id.equals(dayId))) throw new NotFoundException('Itinerary day not found');
    await this.currency(input.currency);
    const entry = { _id: new Types.ObjectId(), ...this.changes(input) };
    const day = await this.write(record._id, dayId, actor, { $concatArrays: [{ $ifNull: ['$$day.budgetEntries', []] }, { $literal: [entry] }] });
    return serializeBudgetEntry(day.budgetEntries.find((item) => item._id.equals(entry._id))!);
  }
  async list(value: string, dayValue: string, actor: AuthenticatedUser) {
    const record = await this.owned(value, actor), dayId = this.id(dayValue);
    const day = (record.days ?? []).find((item) => item._id.equals(dayId));
    if (!day) throw new NotFoundException('Itinerary day not found');
    return { items: (day.budgetEntries ?? []).map(serializeBudgetEntry) };
  }
  async update(value: string, actor: AuthenticatedUser, input: UpdateBudgetEntryDto) {
    const record = await this.owned(value, actor, true), entryId = this.id(value);
    const day = record.days.find((item) => item.budgetEntries?.some((entry) => entry._id.equals(entryId)))!;
    const original = day.budgetEntries.find((entry) => entry._id.equals(entryId))!;
    const changes = this.changes(input);
    if (!Object.keys(changes).length) throw new BadRequestException('Provide at least one budget field');
    await this.currency(input.currency ?? original.currency);
    const updated = await this.write(record._id, day._id, actor, { $map: {
      input: '$$day.budgetEntries', as: 'entry', in: { $cond: [{ $eq: ['$$entry._id', entryId] },
        { $mergeObjects: ['$$entry', { $literal: changes }] }, '$$entry'] },
    } }, original);
    return serializeBudgetEntry(updated.budgetEntries.find((entry) => entry._id.equals(entryId))!);
  }
  async remove(value: string, actor: AuthenticatedUser) {
    const record = await this.owned(value, actor, true), entryId = this.id(value);
    const day = record.days.find((item) => item.budgetEntries?.some((entry) => entry._id.equals(entryId)))!;
    await this.write(record._id, day._id, actor, { $filter: {
      input: '$$day.budgetEntries', as: 'entry', cond: { $ne: ['$$entry._id', entryId] },
    } }, { _id: entryId });
    return { deleted: true };
  }
  async summary(value: string, actor: AuthenticatedUser) {
    const record = await this.owned(value, actor);
    return this.calculator.summarize(record.startDate, record.days ?? [], record.transportCosts ?? [], await this.bookings?.costs(record) ?? []);
  }
}
