import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';

@Module({})
export class ItinerariesModule {
  static forRoot(): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Itinerary.name, schema: ItinerarySchema },
            ]),
          ]
        : [],
      controllers: [ItinerariesController],
      providers: [ItinerariesService],
      exports: [ItinerariesService],
    };
  }
}
