import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AirportReferenceService } from './airport-reference.service';
import { AirportsController } from './airports.controller';
import { FlightCabinsController } from './flight-cabins.controller';
import { FlightCabinsService } from './flight-cabins.service';
import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

@Module({})
export class FlightsModule {
  static forRoot(): DynamicModule {
    return {
      module: FlightsModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Airport.name, schema: AirportSchema },
              { name: City.name, schema: CitySchema },
              { name: Country.name, schema: CountrySchema },
              { name: Flight.name, schema: FlightSchema },
              { name: Airline.name, schema: AirlineSchema },
              { name: User.name, schema: UserSchema },
            ]),
          ]
        : [],
      controllers: [AirportsController, FlightsController, FlightCabinsController],
      providers: [AirportReferenceService, FlightsService, FlightCabinsService],
      exports: [AirportReferenceService, FlightsService, FlightCabinsService],
    };
  }
}
