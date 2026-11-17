import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { MediaModule } from '../media/media.module';
import { HotelsController } from './hotels.controller';
import { HotelsService } from './hotels.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';

@Module({})
export class HotelsModule {
  static forRoot(): DynamicModule {
    return {
      module: HotelsModule,
      imports: [
        MediaModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Hotel.name, schema: HotelSchema },
                { name: User.name, schema: UserSchema },
                { name: City.name, schema: CitySchema },
                { name: Country.name, schema: CountrySchema },
              ]),
            ]
          : []),
      ],
      controllers: [HotelsController],
      providers: [HotelsService],
      exports: [HotelsService],
    };
  }
}
