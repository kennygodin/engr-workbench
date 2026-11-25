import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { SecurityService } from './security.service';
import { AssistSecurityDto } from './security.dto';

@Controller('repos/:repoId/security')
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  /** The latest static scan for the repo, or null when none has run yet. */
  @Get()
  async latest(@Param('repoId') repoId: string) {
    return this.security.latest(repoId);
  }

  /** Starts a new scan: the report exists right away and fills in when done. */
  @Post()
  async start(@Param('repoId') repoId: string) {
    return this.security.start(repoId);
  }

  /** Creates a change run for one finding; the pipeline does the rest. */
  @Post('assist')
  async assist(
    @Param('repoId') repoId: string,
    @Body() dto: AssistSecurityDto,
  ) {
    return this.security.assist(repoId, dto.findingId);
  }
}
