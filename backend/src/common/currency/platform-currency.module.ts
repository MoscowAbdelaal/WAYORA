import { DynamicModule, Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Country, CountrySchema } from '../reference/country.schema';
import { PlatformCurrencyService } from './platform-currency.service';

@Global()
@Module({})
export class PlatformCurrencyModule {
  static forRoot(): DynamicModule {
    return {
      module: PlatformCurrencyModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Country.name, schema: CountrySchema },
            ]),
          ]
        : [],
      providers: [PlatformCurrencyService],
      exports: [PlatformCurrencyService],
    };
  }
}
