import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaUploadController } from './media-upload.controller';
import { MediaUploadService } from './media-upload.service';
import { MediaAsset, MediaAssetSchema } from './schemas/media-asset.schema';
import { Itinerary, ItinerarySchema } from '../../itineraries/schemas/itinerary.schema';

@Module({})
export class MediaModule {
  static forRoot(): DynamicModule {
    return {
      module: MediaModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([{ name: MediaAsset.name, schema: MediaAssetSchema },
            { name: Itinerary.name, schema: ItinerarySchema }])]
        : [],
      controllers: [MediaUploadController],
      providers: [MediaUploadService],
      exports: [MediaUploadService],
    };
  }
}
