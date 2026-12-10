import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaUploadController } from './media-upload.controller';
import { MediaUploadService } from './media-upload.service';
import { MediaAsset, MediaAssetSchema } from './schemas/media-asset.schema';
import { Itinerary, ItinerarySchema } from '../../itineraries/schemas/itinerary.schema';
import { BlogPost, BlogPostSchema } from '../blog/schemas/blog-post.schema';

@Module({})
export class MediaModule {
  static forRoot(): DynamicModule {
    return {
      module: MediaModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([
            { name: MediaAsset.name, schema: MediaAssetSchema },
            { name: Itinerary.name, schema: ItinerarySchema },
            { name: BlogPost.name, schema: BlogPostSchema },
          ])]
        : [],
      controllers: [MediaUploadController],
      providers: [MediaUploadService],
      exports: [MediaUploadService],
    };
  }
}
