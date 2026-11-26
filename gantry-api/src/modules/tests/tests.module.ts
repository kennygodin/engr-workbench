import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { AlertsModule } from '../alerts';
import { WorkspacesModule } from '../workspaces';
import { TestsController } from './tests.controller';
import { TestsService } from './tests.service';

/** API surface for scheduled full-suite runs and the regression baseline (P14). */
@Module({
  imports: [ActivityModule, AlertsModule, WorkspacesModule],
  controllers: [TestsController],
  providers: [TestsService],
  exports: [TestsService],
})
export class TestsModule {}
