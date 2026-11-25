import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ExportService } from './export.service';

@ApiTags('export')
@Controller('public/share')
export class ShareController {
  constructor(private readonly exportService: ExportService) {}

  /** Public read-only snapshot for a shared catalog link. */
  @Get(':token')
  shared(@Param('token') token: string) {
    return this.exportService.shared(token);
  }
}
