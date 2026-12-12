import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Model } from 'mongoose';
import { FlightSeatAssignment } from '../flights/schemas/flight-seat-assignment.schema';

/** Drops the pre-FLT-28 index that allowed only one seat per passenger across an entire booking. */
@Injectable()
export class FlightSeatAssignmentIndexMigration implements OnModuleInit {
  private readonly logger = new Logger(FlightSeatAssignmentIndexMigration.name);

  constructor(
    @Optional() @InjectModel(FlightSeatAssignment.name)
    private readonly assignments?: Model<FlightSeatAssignment>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.assignments) return;
    const collection = this.assignments.collection;
    let indexes: Awaited<ReturnType<typeof collection.indexes>>;
    try {
      indexes = await collection.indexes();
    } catch (error) {
      if ((error as { code?: number }).code === 26) return;
      throw error;
    }
    const legacy = indexes.find((index) =>
      index.unique === true &&
      sameKeys(index.key, ['bookingId', 'passengerId']),
    );
    if (!legacy?.name) return;

    await collection.dropIndex(legacy.name);
    this.logger.log(`Removed obsolete flight seat index ${legacy.name}`);
  }
}

function sameKeys(key: Record<string, unknown> | undefined, expected: string[]): boolean {
  return Boolean(key) && Object.keys(key!).length === expected.length &&
    expected.every((field) => key![field] === 1);
}
