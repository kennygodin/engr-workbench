import 'reflect-metadata';
import type { ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { appConfig, gantryConfig } from './config';
import { configureApprovals } from './modules/identity/approval-policy';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  configureApprovals(
    app.get<ConfigType<typeof gantryConfig>>(gantryConfig.KEY),
  );
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  if (config.swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Gantry API').setVersion('0.1.0').build(),
    );
    SwaggerModule.setup('api/docs', app, document);
  }
  await app.listen(config.port);
}

void bootstrap();
