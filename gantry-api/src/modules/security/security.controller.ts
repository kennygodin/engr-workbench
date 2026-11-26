import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { SecurityService } from './security.service';
import { AssistSecurityDto, IgnoreSecurityFindingDto } from './security.dto';
import { StartRuntimeCheckDto } from './runtime-security.dto';

@Controller('repos/:repoId/security')
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  /** Latest scan with its findings, or null when none has run yet. */
  @Get()
  async latest(@Param('repoId') repoId: string) {
    return this.security.latest(repoId);
  }

  /** Latest live runtime check with its findings, or null (P12). */
  @Get('runtime')
  async latestRuntime(@Param('repoId') repoId: string) {
    return this.security.latestRuntime(repoId);
  }

  /** Live deployment gate state, including the reason a deploy would be blocked. */
  @Get('gate')
  async gate(@Param('repoId') repoId: string) {
    return this.security.gate(repoId);
  }

  /** Starts a new scan: the report exists right away and fills in when done. */
  @Post()
  async start(@Param('repoId') repoId: string) {
    return this.security.start(repoId);
  }

  /** Starts an on-demand check of a deployed URL; runtime findings do not gate deploys. */
  @Post('runtime')
  async startRuntime(
    @Param('repoId') repoId: string,
    @Body() dto: StartRuntimeCheckDto,
  ) {
    return this.security.startRuntime(repoId, dto);
  }

  /** Creates a change run for one finding; the pipeline does the rest. */
  @Post('assist')
  async assist(
    @Param('repoId') repoId: string,
    @Body() dto: AssistSecurityDto,
  ) {
    return this.security.assist(repoId, dto.findingId);
  }

  /** Dismiss (or restore) a false positive so it no longer blocks the gate. */
  @Patch('findings/:findingId/ignore')
  async ignoreFinding(
    @Param('repoId') repoId: string,
    @Param('findingId') findingId: string,
    @Body() dto: IgnoreSecurityFindingDto,
  ) {
    return this.security.ignoreFinding(repoId, findingId, dto);
  }
}
