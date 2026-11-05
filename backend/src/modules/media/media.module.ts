import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaUploadController } from './media-upload.controller';
import { MediaUploadService } from './media-upload.service';
import { MediaAsset, MediaAssetSchema } from './schemas/media-asset.schema';

@Module({})
export class MediaModule {
  static forRoot(): DynamicModule {
    return {
      module: MediaModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([{ name: MediaAsset.name, schema: MediaAssetSchema }])]
        : [],
      controllers: [MediaUploadController],
      providers: [MediaUploadService],
      exports: [MediaUploadService],
    };
  }
}
