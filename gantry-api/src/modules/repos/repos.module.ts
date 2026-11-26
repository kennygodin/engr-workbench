import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { AlertsModule } from '../alerts';
import { ExportModule } from '../export';
import { GithubModule } from '../github';
import { IdentityModule } from '../identity';
import { IndexingModule } from '../indexing';
import { RolloutModule } from '../rollout';
import { SecurityModule } from '../security';
import { WorkspacesModule } from '../workspaces';
import { ReposController } from './repos.controller';
import { ReposService } from './repos.service';

@Module({
  imports: [
    ActivityModule,
    AlertsModule,
    GithubModule,
    IndexingModule,
    SecurityModule,
    WorkspacesModule,
    ExportModule,
    IdentityModule,
    RolloutModule,
  ],
  controllers: [ReposController],
  providers: [ReposService],
  exports: [ReposService],
})
export class ReposModule {}
