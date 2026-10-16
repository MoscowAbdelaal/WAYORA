import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });

    it('should return health status with ok', () => {
      const health = appController.getHealth();
      expect(health.status).toBe('ok');
      expect(health.service).toBe('wayora-backend');
      expect(health.uptime).toBeGreaterThanOrEqual(0);
    });

    it.each([
      [1, 'connected'],
      [2, 'connecting'],
      [0, 'disconnected'],
      [3, 'disconnected'],
    ])('should report database status "%s" for readyState %s', async (readyState, status) => {
      const app: TestingModule = await Test.createTestingModule({
        controllers: [AppController],
        providers: [
          AppService,
          {
            provide: getConnectionToken(),
            useValue: { readyState },
          },
        ],
      }).compile();
      const controller = app.get<AppController>(AppController);

      expect(controller.getHealth().database.status).toBe(status);
    });
  });
});
