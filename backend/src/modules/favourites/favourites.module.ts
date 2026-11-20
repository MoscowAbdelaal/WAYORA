import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Favourite, FavouriteSchema } from './schemas/favourite.schema';
import { FavouritesController } from './favourites.controller';
import { FavouritesService } from './favourites.service';

@Module({})
export class FavouritesModule {
  static forRoot(): DynamicModule {
    return {
      module: FavouritesModule,
      imports: process.env.MONGODB_URI ? [MongooseModule.forFeature([{ name: Favourite.name, schema: FavouriteSchema }])] : [],
      controllers: [FavouritesController],
      providers: [FavouritesService],
      exports: [FavouritesService],
    };
  }
}
