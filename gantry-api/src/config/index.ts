import { ConfigModule } from '@nestjs/config';
import { appConfig } from './app.config';
import { databaseConfig } from './database.config';
import { validateEnv } from './env.validation';
import { gantryConfig } from './gantry.config';
import { redisConfig } from './redis.config';

export { appConfig, databaseConfig, gantryConfig, redisConfig };

/** Used by both the API and the worker so both validate the environment the same way. */
export const RootConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  cache: true,
  load: [appConfig, databaseConfig, gantryConfig, redisConfig],
  validate: validateEnv,
});
