import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';

@Injectable()
export class AdminSelectionOptionsService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
  ) {}

  async list() {
    if (!this.users || !this.airlines || !this.hotels || !this.cities) {
      throw new ServiceUnavailableException('Administrative selection options are unavailable because the database is not configured');
    }
    try {
      const [accounts, airlines, hotels] = await Promise.all([
        this.users.find({ role: { $in: [UserRole.RegisteredUser, UserRole.AirlineModerator, UserRole.HotelModerator] } })
          .select('_id name email role status').sort({ name: 1, email: 1 }).lean().exec(),
        this.airlines.find({}).select('_id name code status').sort({ name: 1, _id: 1 }).lean().exec(),
        this.hotels.find({}).select('_id name cityId countryCode status').sort({ name: 1, _id: 1 }).lean().exec(),
      ]);
      const cities = await this.cities.find({ city_id: { $in: hotels.map((hotel) => hotel.cityId) } })
        .select('city_id name').lean().exec();
      const cityNames = new Map(cities.map((city) => [city.city_id, city.name]));
      return {
        accounts: accounts.map((account) => ({
          id: account._id.toString(),
          name: account.name,
          email: account.email,
          role: account.role,
          status: account.status ?? AccountStatus.Active,
        })),
        airlines: airlines.map((airline) => ({
          id: airline._id.toString(),
          name: airline.name,
          code: airline.code,
          status: airline.status ?? ProviderStatus.Active,
        })),
        hotels: hotels.map((hotel) => ({
          id: hotel._id.toString(),
          name: hotel.name,
          cityId: hotel.cityId,
          cityName: cityNames.get(hotel.cityId) ?? null,
          countryCode: hotel.countryCode,
          status: hotel.status ?? ProviderStatus.Active,
        })),
      };
    } catch {
      throw new ServiceUnavailableException('Administrative selection options could not be read');
    }
  }
}
