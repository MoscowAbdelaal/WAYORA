import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { MediaModule } from '../media/media.module';
import { AirlineCancellationPolicyController } from './airline-cancellation-policy.controller';
import { AirlineCancellationPolicyService } from './airline-cancellation-policy.service';
import { AirlinesController } from './airlines.controller';
import { AirlinesService } from './airlines.service';
import { Airline, AirlineSchema } from './schemas/airline.schema';

@Module({})
export class AirlinesModule {
  static forRoot(): DynamicModule {
    return {
      module: AirlinesModule,
      imports: [
        MediaModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Airline.name, schema: AirlineSchema },
                { name: User.name, schema: UserSchema },
              ]),
            ]
          : []),
      ],
      controllers: [AirlinesController, AirlineCancellationPolicyController],
      providers: [AirlinesService, AirlineCancellationPolicyService],
      exports: [AirlinesService, AirlineCancellationPolicyService],
    };
  }
}
