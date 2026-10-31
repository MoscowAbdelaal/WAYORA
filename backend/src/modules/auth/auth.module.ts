import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthController } from './auth.controller';
import { AccessTokenGuard } from './access-token.guard';
import { AuthSession, AuthSessionSchema } from './schemas/auth-session.schema';
import { AuthSessionService } from './auth-session.service';
import { AuthService } from './auth.service';
import { User, UserSchema } from './schemas/user.schema';

@Module({})
export class AuthModule {
  static forRoot(): DynamicModule {
    const imports = process.env.MONGODB_URI
      ? [
          MongooseModule.forFeature([
            { name: User.name, schema: UserSchema },
            { name: AuthSession.name, schema: AuthSessionSchema },
          ]),
        ]
      : [];

    return {
      module: AuthModule,
      imports,
      controllers: [AuthController],
      providers: [AuthService, AuthSessionService, AccessTokenGuard],
    };
  }
}
