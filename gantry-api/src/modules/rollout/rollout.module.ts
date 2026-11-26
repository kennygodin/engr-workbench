import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { AlertsModule } from '../alerts';
import { IdentityModule } from '../identity';
import { SecurityModule } from '../security';
import { WorkspacesModule } from '../workspaces';
import { RolloutController } from './rollout.controller';
import { RolloutService } from './rollout.service';

/** P13: auto-rollout after a merged, green PR and rollback on failed health. */
@Module({
  imports: [
    ActivityModule,
    AlertsModule,
    IdentityModule,
    SecurityModule,
    WorkspacesModule,
  ],
  controllers: [RolloutController],
  providers: [RolloutService],
  exports: [RolloutService],
})
export class RolloutModule {}
