import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RefundService } from './refund.service';
import { Refund, RefundSchema } from './schemas/refund.schema';

/** Payments module (PAY-01/PAY-03). Currently holds only the minimal refund-request record used by FLT-06. */
@Module({})
export class PaymentsModule {
  static forRoot(): DynamicModule {
    return {
      module: PaymentsModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([{ name: Refund.name, schema: RefundSchema }])]
        : [],
      providers: [RefundService],
      exports: [RefundService],
    };
  }
}
