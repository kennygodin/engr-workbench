import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { SecurityService } from './security.service';

/**
 * Worker-only scheduler for P12. The interval is global; each repo opts in with
 * runtimeCheckEnabled. A value of 0 keeps checks on-demand only.
 */
@Injectable()
export class RuntimeSecurityScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RuntimeSecurityScheduler.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly security: SecurityService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  onModuleInit() {
    const minutes = this.config.runtimeCheckIntervalMinutes;
    if (!minutes) {
      this.logger.log('Scheduled runtime checks disabled');
      return;
    }
    this.timer = setInterval(() => {
      void this.security.startScheduledChecks().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Runtime check scheduler tick failed: ${message}`);
      });
    }, minutes * 60_000);
    this.timer.unref?.();
    this.logger.log(`Scheduled runtime checks every ${minutes} minute(s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
