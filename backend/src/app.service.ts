import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  getHealth() {
    return {
      status: 'ok',
      service: 'wayora-backend',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      database: {
        configured: Boolean(process.env.MONGODB_URI),
        status: process.env.MONGODB_URI ? 'connected_or_connecting' : 'disconnected (no URI provided)',
      },
    };
  }
}
