import { Module } from '@nestjs/common';
import { ExportService } from './export.service';
import { ShareController } from './share.controller';

@Module({
  controllers: [ShareController],
  providers: [ExportService],
  exports: [ExportService],
})
export class ExportModule {}
