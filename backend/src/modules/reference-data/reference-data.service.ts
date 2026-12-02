import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';

export interface ReferenceCatalog {
  countries: Array<{ code: string; name: string; currency: string | null }>;
  cities: Array<{ city_id: string; name: string; country_code: string }>;
  attractions: Array<{ attraction_id: string; name: string; city_id: string }>;
}

@Injectable()
export class ReferenceDataService {
  constructor(
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Attraction.name) private readonly attractions?: Model<Attraction>,
  ) {}

  async list(): Promise<ReferenceCatalog> {
    if (!this.countries || !this.cities || !this.attractions) {
      throw new ServiceUnavailableException('Reference data is unavailable because the database is not configured');
    }
    try {
      const [countries, cities, attractions] = await Promise.all([
        this.countries.find({}, { _id: 0, code: 1, name: 1, currency: 1 }).sort({ name: 1, code: 1 }).lean().exec(),
        this.cities.find({}, { _id: 0, city_id: 1, name: 1, country_code: 1 }).sort({ name: 1, city_id: 1 }).lean().exec(),
        this.attractions.find({}, { _id: 0, attraction_id: 1, name: 1, city_id: 1 }).sort({ name: 1, attraction_id: 1 }).lean().exec(),
      ]);
      if (countries.length === 0 || cities.length === 0) {
        throw new ServiceUnavailableException('Reference data has not been seeded');
      }
      return {
        countries: countries.map((item) => ({ code: item.code, name: item.name, currency: item.currency ?? null })),
        cities: cities.map((item) => ({ city_id: item.city_id, name: item.name, country_code: item.country_code })),
        attractions: attractions.map((item) => ({ attraction_id: item.attraction_id, name: item.name, city_id: item.city_id })),
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Reference data could not be read');
    }
  }
}
