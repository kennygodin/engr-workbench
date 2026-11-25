import { Module } from '@nestjs/common';
import { IndexingService } from './indexing.service';
import { ModulesController } from './modules.controller';

@Module({
  controllers: [ModulesController],
  providers: [IndexingService],
  exports: [IndexingService],
})
export class IndexingModule {}
