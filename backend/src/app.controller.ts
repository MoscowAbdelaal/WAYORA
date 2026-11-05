import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('System')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'API root welcome endpoint' })
  @ApiResponse({ status: 200, description: 'Service welcome message' })
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  @ApiOperation({ summary: 'Service and database health check' })
  @ApiResponse({
    status: 200,
    description: 'System health status and uptime',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'ok' },
        service: { type: 'string', example: 'wayora-backend' },
        timestamp: { type: 'string', example: '2026-10-16T18:00:00.000Z' },
        uptime: { type: 'number', example: 12 },
        environment: { type: 'string', example: 'development' },
        database: {
          type: 'object',
          properties: {
            configured: { type: 'boolean', example: false },
            status: { type: 'string', enum: ['connected', 'connecting', 'disconnected'], example: 'disconnected' },
          },
        },
      },
    },
  })
  getHealth() {
    return this.appService.getHealth();
  }
}
