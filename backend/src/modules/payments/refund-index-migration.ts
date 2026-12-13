import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Refund } from './schemas/refund.schema';

/** Removes the former one-refund-per-booking constraint for multiple fare/cancellation refund operations. */
@Injectable()
export class RefundIndexMigration implements OnModuleInit {
  private readonly logger = new Logger(RefundIndexMigration.name);

  constructor(
    @Optional() @InjectModel(Refund.name)
    private readonly refunds?: Model<Refund>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.refunds) return;
    let indexes: Awaited<ReturnType<typeof this.refunds.collection.indexes>>;
    try {
      indexes = await this.refunds.collection.indexes();
    } catch (error) {
      if ((error as { code?: number }).code === 26) return;
      throw error;
    }
    const legacy = indexes.find((index) =>
      index.unique === true &&
      Object.keys(index.key ?? {}).length === 1 &&
      index.key?.bookingId === 1,
    );
    if (!legacy?.name) return;
    await this.refunds.collection.dropIndex(legacy.name);
    this.logger.log(`Removed obsolete refund index ${legacy.name}`);
  }
}
