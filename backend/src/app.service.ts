import { InjectConnection } from '@nestjs/mongoose';
import { Injectable, Optional } from '@nestjs/common';
import { Connection } from 'mongoose';

@Injectable()
export class AppService {
  constructor(
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  getHello(): string {
    return 'Hello World!';
  }

  getHealth() {
    const databaseStatus =
      this.connection?.readyState === 1
        ? 'connected'
        : this.connection?.readyState === 2
          ? 'connecting'
          : 'disconnected';

    return {
      status: 'ok',
      service: 'wayora-backend',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      database: {
        configured: Boolean(process.env.MONGODB_URI),
        status: databaseStatus,
      },
    };
  }
}
