import { DynamicModule, Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
@Global()
@Module({})
export class ItinerariesModule {
  static forRoot(): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: process.env.MONGODB_URI ? [MongooseModule.forFeature([{ name: Itinerary.name, schema: ItinerarySchema }, { name: User.name, schema: UserSchema }])] : [],
      controllers: [ItinerariesController], providers: [ItinerariesService], exports: [ItinerariesService],
    };
  }
}
