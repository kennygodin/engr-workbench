import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4100),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  swaggerEnabled: process.env.SWAGGER_ENABLED === 'true',
}));
