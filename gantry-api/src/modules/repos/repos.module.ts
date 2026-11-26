import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { ExportModule } from '../export';
import { GithubModule } from '../github';
import { IdentityModule } from '../identity';
import { IndexingModule } from '../indexing';
import { WorkspacesModule } from '../workspaces';
import { ReposController } from './repos.controller';
import { ReposService } from './repos.service';

@Module({
  imports: [
    ActivityModule,
    GithubModule,
    IndexingModule,
    WorkspacesModule,
    ExportModule,
    IdentityModule,
  ],
  controllers: [ReposController],
  providers: [ReposService],
})
export class ReposModule {}
