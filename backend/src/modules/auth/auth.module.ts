import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User, UserSchema } from './schemas/user.schema';

@Module({})
export class AuthModule {
  static forRoot(): DynamicModule {
    const imports = process.env.MONGODB_URI
      ? [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }])]
      : [];

    return {
      module: AuthModule,
      imports,
      controllers: [AuthController],
      providers: [AuthService],
    };
  }
}
