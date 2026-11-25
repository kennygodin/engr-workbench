import { Module } from '@nestjs/common';
import { ExportModule } from '../export';
import { GithubModule } from '../github';
import { IndexingModule } from '../indexing';
import { WorkspacesModule } from '../workspaces';
import { ReposController } from './repos.controller';
import { ReposService } from './repos.service';

@Module({
  imports: [GithubModule, IndexingModule, WorkspacesModule, ExportModule],
  controllers: [ReposController],
  providers: [ReposService],
})
export class ReposModule {}
