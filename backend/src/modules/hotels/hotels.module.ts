import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { MediaModule } from '../media/media.module';
import { HotelsController } from './hotels.controller';
import { HotelCancellationPolicyService } from './hotel-cancellation-policy.service';
import { HotelSearchController } from './hotel-search.controller';
import { HOTEL_SEARCH_CLOCK, HotelSearchService } from './hotel-search.service';
import { HotelAvailableRoomsService } from './hotel-available-rooms.service';
import { HotelsService } from './hotels.service';
import { HotelRoomsService } from './hotel-rooms.service';
import { HotelRoom, HotelRoomSchema } from './schemas/hotel-room.schema';
import { HotelReview, HotelReviewSchema } from './schemas/hotel-review.schema';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HOTEL_ROOM_AVAILABILITY } from './hotel-room-availability';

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
                { name: HotelRoom.name, schema: HotelRoomSchema },
                { name: HotelReview.name, schema: HotelReviewSchema },
                { name: User.name, schema: UserSchema },
                { name: City.name, schema: CitySchema },
                { name: Country.name, schema: CountrySchema },
              ]),
            ]
          : []),
      ],
      controllers: [HotelSearchController, HotelsController],
      providers: [
        HotelsService,
        HotelRoomsService,
        HotelCancellationPolicyService,
        HotelSearchService,
        HotelAvailableRoomsService,
        { provide: HOTEL_ROOM_AVAILABILITY, useExisting: HotelRoomsService },
        { provide: HOTEL_SEARCH_CLOCK, useValue: () => new Date() },
      ],
      exports: [HotelsService, HotelRoomsService, HotelCancellationPolicyService, HotelSearchService, HotelAvailableRoomsService],
    };
  }
}
