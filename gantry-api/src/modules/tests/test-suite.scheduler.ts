import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { TestsService } from './tests.service';

/**
 * Worker-only tick for P14. The tick interval is global; each repo opts in and
 * sets its own cadence. A value of 0 keeps runs on demand only.
 */
@Injectable()
export class TestSuiteScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestSuiteScheduler.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly tests: TestsService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  onModuleInit() {
    const minutes = this.config.testSchedulerTickMinutes;
    if (!minutes) {
      this.logger.log('Scheduled test runs disabled');
      return;
    }
    this.timer = setInterval(() => {
      void this.tests.startScheduledRuns().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Test scheduler tick failed: ${message}`);
      });
    }, minutes * 60_000);
    this.timer.unref?.();
    this.logger.log(`Test scheduler ticking every ${minutes} minute(s)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
