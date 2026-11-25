import { Module } from '@nestjs/common';
import { GithubModule } from '../github';
import { IndexingModule } from '../indexing';
import { ReposController } from './repos.controller';
import { ReposService } from './repos.service';

@Module({
  imports: [GithubModule, IndexingModule],
  controllers: [ReposController],
  providers: [ReposService],
})
export class ReposModule {}
