import { RefundIndexMigration } from './refund-index-migration';

describe('RefundIndexMigration', () => {
  it('removes only the former unique one-refund-per-booking index', async () => {
    const dropIndex = jest.fn().mockResolvedValue('bookingId_1');
    const refunds = { collection: { indexes: jest.fn().mockResolvedValue([
      { name: '_id_', key: { _id: 1 } },
      { name: 'bookingId_1', key: { bookingId: 1 }, unique: true },
      { name: 'idempotencyKey_1', key: { idempotencyKey: 1 }, unique: true },
    ]), dropIndex } };

    await new RefundIndexMigration(refunds as never).onModuleInit();

    expect(dropIndex).toHaveBeenCalledWith('bookingId_1');
  });

  it('does nothing when the legacy index is absent or the collection is not created yet', async () => {
    const dropIndex = jest.fn();
    const refunds = { collection: { indexes: jest.fn().mockResolvedValue([
      { name: 'bookingId_1', key: { bookingId: 1 } },
    ]), dropIndex } };
    await new RefundIndexMigration(refunds as never).onModuleInit();
    expect(dropIndex).not.toHaveBeenCalled();

    const missing = { collection: { indexes: jest.fn().mockRejectedValue({ code: 26 }) } };
    await expect(new RefundIndexMigration(missing as never).onModuleInit()).resolves.toBeUndefined();
  });
});
