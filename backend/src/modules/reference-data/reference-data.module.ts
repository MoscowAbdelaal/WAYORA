import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { ReferenceDataController } from './reference-data.controller';
import { ReferenceDataService } from './reference-data.service';

@Module({})
export class ReferenceDataModule {
  static forRoot(): DynamicModule {
    return {
      module: ReferenceDataModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([
              { name: Country.name, schema: CountrySchema },
              { name: City.name, schema: CitySchema },
              { name: Attraction.name, schema: AttractionSchema },
            ])]
        : [],
      controllers: [ReferenceDataController],
      providers: [ReferenceDataService],
    };
  }
}
