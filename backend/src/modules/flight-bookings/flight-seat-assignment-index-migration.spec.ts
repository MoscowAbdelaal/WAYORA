import { FlightSeatAssignmentIndexMigration } from './flight-seat-assignment-index-migration';

describe('FlightSeatAssignmentIndexMigration (FLT-28)', () => {
  it('removes the legacy per-passenger unique index so each round-trip segment can have a seat', async () => {
    const dropIndex = jest.fn().mockResolvedValue('bookingId_1_passengerId_1');
    const assignments = { collection: { indexes: jest.fn().mockResolvedValue([
      { name: '_id_', key: { _id: 1 } },
      { name: 'bookingId_1_passengerId_1', key: { bookingId: 1, passengerId: 1 }, unique: true },
      { name: 'bookingId_1_passengerId_1_flightId_1', key: { bookingId: 1, passengerId: 1, flightId: 1 }, unique: true },
    ]), dropIndex } };

    await new FlightSeatAssignmentIndexMigration(assignments as never).onModuleInit();

    expect(dropIndex).toHaveBeenCalledWith('bookingId_1_passengerId_1');
  });

  it('leaves the flight-seat uniqueness index and the new segment index in place', async () => {
    const dropIndex = jest.fn();
    const assignments = { collection: { indexes: jest.fn().mockResolvedValue([
      { name: 'flightId_1_cabinId_1_seatId_1', key: { flightId: 1, cabinId: 1, seatId: 1 }, unique: true },
      { name: 'bookingId_1_passengerId_1_flightId_1', key: { bookingId: 1, passengerId: 1, flightId: 1 }, unique: true },
    ]), dropIndex } };

    await new FlightSeatAssignmentIndexMigration(assignments as never).onModuleInit();

    expect(dropIndex).not.toHaveBeenCalled();
  });
});
