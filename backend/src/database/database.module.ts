import { DynamicModule, Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { setServers } from 'node:dns';

const logger = new Logger('DatabaseModule');

@Module({})
export class DatabaseModule {
  static forRoot(uriOverride?: string): DynamicModule {
    const uri = uriOverride ?? process.env.MONGODB_URI;

    if (!uri) {
      logger.warn(
        'MONGODB_URI is not set in environment. Database connection is inactive. Provide MONGODB_URI in backend/.env to connect to MongoDB Atlas.',
      );
      return {
        module: DatabaseModule,
        exports: [],
      };
    }

    return {
      module: DatabaseModule,
      imports: [
        MongooseModule.forRootAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => {
            const dnsServers = configService.get<string>('DNS_SERVERS');
            if (dnsServers?.trim()) {
              setServers(dnsServers.split(',').map((server) => server.trim()).filter(Boolean));
            }
            return {
              uri: uriOverride ?? configService.get<string>('database.uri'),
              serverSelectionTimeoutMS: 5000,
            };
          },
        }),
      ],
      exports: [MongooseModule],
    };
  }
}

