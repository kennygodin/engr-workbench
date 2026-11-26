import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { AlertsService } from './alerts.service';
import {
  CreateAlertRuleDto,
  ResolveAlertDto,
  UpdateAlertRuleDto,
} from './alerts.dto';

/** Alert rule CRUD and the in-app alert inbox for one repo (P11). */
@Controller('repos/:repoId/alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get('rules')
  listRules(@Param('repoId') repoId: string) {
    return this.alerts.listRules(repoId);
  }

  @Post('rules')
  createRule(@Param('repoId') repoId: string, @Body() dto: CreateAlertRuleDto) {
    return this.alerts.createRule(repoId, dto);
  }

  @Patch('rules/:ruleId')
  updateRule(
    @Param('repoId') repoId: string,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateAlertRuleDto,
  ) {
    return this.alerts.updateRule(repoId, ruleId, dto);
  }

  @Delete('rules/:ruleId')
  deleteRule(@Param('repoId') repoId: string, @Param('ruleId') ruleId: string) {
    return this.alerts.deleteRule(repoId, ruleId);
  }

  /** Newest alerts first; used by the repo's Alerts tab. */
  @Get()
  listAlerts(@Param('repoId') repoId: string) {
    return this.alerts.listAlerts(repoId);
  }

  @Post(':alertId/resolve')
  resolveAlert(
    @Param('repoId') repoId: string,
    @Param('alertId') alertId: string,
    @Body() dto: ResolveAlertDto,
  ) {
    return this.alerts.resolveAlert(repoId, alertId, dto);
  }
}
