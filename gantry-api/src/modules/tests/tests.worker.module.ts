import { Module } from '@nestjs/common';
import { ReposModule } from '../repos';
import { RepoSyncProcessor } from './repo-sync.processor';
import { RepoSyncScheduler } from './repo-sync.scheduler';
import { TestSuiteScheduler } from './test-suite.scheduler';
import { TestsModule } from './tests.module';
import { TestsProcessor } from './tests.processor';

/** Worker-only processors and opt-in schedulers (P14). */
@Module({
  imports: [TestsModule, ReposModule],
  providers: [
    TestsProcessor,
    RepoSyncProcessor,
    TestSuiteScheduler,
    RepoSyncScheduler,
  ],
})
export class TestsWorkerModule {}
