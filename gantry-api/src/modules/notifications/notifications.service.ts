import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { RunStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { gantryConfig } from '../../config';

/** Statuses worth paging people on; everything else stays quiet. */
export const NOTIFY_STATUSES: RunStatus[] = [
  'awaiting_plan_approval',
  'awaiting_change_approval',
  'failed',
  'pr_opened',
];

/** Posts Slack messages about runs (webhook URL: SLACK_WEBHOOK_URL). Never throws. */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(gantryConfig.KEY)
    private readonly config: ConfigType<typeof gantryConfig>,
  ) {}

  async run(runId: string, status: RunStatus) {
    if (!NOTIFY_STATUSES.includes(status)) return;
    const webhook = this.config.slackWebhookUrl;
    if (!webhook) return;
    try {
      const run = await this.prisma.run.findUnique({
        where: { id: runId },
        select: {
          id: true,
          repo: { select: { fullName: true } },
          prUrl: true,
          error: true,
        },
      });
      if (!run) return;
      const name = run.repo?.fullName ?? run.id.slice(0, 8);
      const line =
        status === 'failed'
          ? `Run failed — ${name}${run.error ? `: ${String(run.error).split('\n')[0].slice(0, 200)}` : ''}`
          : status === 'pr_opened'
            ? `Pull request opened — ${name}${run.prUrl ? ` ${run.prUrl}` : ''}`
            : `A run needs your approval — ${name}`;
      const response = await fetch(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: `[Gantry] ${line} (run ${run.id.slice(0, 8)})`,
        }),
      });
      if (!response.ok) {
        this.logger.warn(`Slack webhook returned ${response.status}`);
      }
    } catch (error) {
      this.logger.error(
        `Slack notification failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Sends an alert-rule notification (P11). Never throws. */
  async alert(input: {
    title: string;
    summary: string;
    severity: string;
    repo?: string;
  }) {
    const webhook = this.config.slackWebhookUrl;
    if (!webhook) return;
    try {
      const response = await fetch(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: `[Gantry][${input.severity}] ${input.title}${input.repo ? ` — ${input.repo}` : ''}: ${input.summary.slice(0, 400)}`,
        }),
      });
      if (!response.ok) {
        this.logger.warn(`Slack webhook returned ${response.status}`);
      }
    } catch (error) {
      this.logger.error(
        `Slack alert failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
