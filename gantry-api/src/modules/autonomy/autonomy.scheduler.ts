import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { AutonomyService } from './autonomy.service';

/** Worker-only refresh tick. The default 0 keeps recommendations on demand. */
@Injectable()
export class AutonomyScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutonomyScheduler.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly autonomy: AutonomyService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  onModuleInit() {
    const minutes = this.config.recommendationRefreshMinutes;
    if (!minutes) {
      this.logger.log('Recommendation refresh disabled (on demand only)');
      return;
    }
    this.timer = setInterval(() => {
      void this.autonomy.refreshAll().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Recommendation refresh failed: ${message}`);
      });
    }, minutes * 60_000);
    this.timer.unref?.();
    this.logger.log(`Recommendation refresh every ${minutes} minute(s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
