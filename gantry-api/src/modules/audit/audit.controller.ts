import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { AuditService } from './audit.service';
import { AssistAuditDto } from './audit.dto';

@Controller('repos/:repoId/audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  /** The latest scorecard for the repo, or null when none has run yet. */
  @Get()
  async latest(@Param('repoId') repoId: string) {
    return this.audit.latest(repoId);
  }

  /** Starts a new audit run: the report exists right away and fills in when done. */
  @Post()
  async start(@Param('repoId') repoId: string) {
    return this.audit.start(repoId);
  }

  /** Creates a change run for one row's recommendation; the pipeline does the rest. */
  @Post('assist')
  async assist(@Param('repoId') repoId: string, @Body() dto: AssistAuditDto) {
    return this.audit.assist(repoId, dto.itemId);
  }
}
