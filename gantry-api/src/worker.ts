import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from './config';
import { configureApprovals } from './modules/identity/approval-policy';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  configureApprovals(
    app.get<ConfigType<typeof gantryConfig>>(gantryConfig.KEY),
  );
  app.enableShutdownHooks();
  await app.init();
  app.get(Logger).log('Gantry worker started');
}

void bootstrap();
