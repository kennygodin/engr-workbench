import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { registerAs } from '@nestjs/config';

function expandHome(path: string) {
  return path.startsWith('~')
    ? resolve(homedir(), path.slice(2))
    : resolve(path);
}

export const gantryConfig = registerAs('gantry', () => {
  const dataDir = expandHome(process.env.GANTRY_DATA_DIR ?? '~/.gantry');
  return {
    dataDir,
    reposDir: resolve(dataDir, 'repos'),
    worktreesDir: resolve(dataDir, 'worktrees'),
    /**
     * Which agent engine runs, and with which models. The engine is the harness
     * (opencode CLI or Claude Agent SDK); the model string picks the provider, so
     * switching to Anthropic or Waya AI is a value here, not code.
     */
    agent: {
      driver: process.env.AGENT_DRIVER ?? 'opencode',
      /** Used by engines with a single model (Claude SDK), and as the fallback. */
      models: {
        default: process.env.AGENT_MODEL ?? 'claude-opus-5-5',
        index:
          process.env.AGENT_MODEL_INDEX ?? 'opencode/deepseek-v4.1-flash-free',
        plan: process.env.AGENT_MODEL_PLAN ?? 'opencode/tidepool-alpha-free',
        maker:
          process.env.AGENT_MODEL_MAKER ?? 'opencode/deepseek-v4.1-flash-free',
        checker:
          process.env.AGENT_MODEL_CHECKER ?? 'opencode/tidepool-alpha-free',
        audit: process.env.AGENT_MODEL_AUDIT ?? 'opencode/tidepool-alpha-free',
      },
      maxTurns: Number(process.env.AGENT_MAX_TURNS ?? 80),
      maxBudgetUsd: Number(process.env.AGENT_MAX_BUDGET_USD ?? 5),
      timeoutMs: Number(process.env.AGENT_TIMEOUT_MS ?? 20 * 60 * 1000),
      /** Engine-specific settings live under the engine's name. */
      opencode: { bin: process.env.OPENCODE_BIN ?? 'opencode' },
    },
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
    /** P19: only this flag allows the audited four-eyes override. */
    /** Optional four-eyes: distinct, role-checked approvers. Off by default: one signed-in person approves. */
    requireFourEyes: process.env.REQUIRE_FOUR_EYES === 'true',
    authDemoMode: process.env.AUTH_DEMO_MODE === 'true',
    securityGateMinSeverity:
      process.env.SECURITY_GATE_MIN_SEVERITY ?? 'critical',
    securityGateRequireScan: process.env.SECURITY_GATE_REQUIRE_SCAN === 'true',
    /** 0 disables the scheduler; on-demand checks still work (P12). */
    runtimeCheckIntervalMinutes: Number(
      process.env.RUNTIME_SECURITY_INTERVAL_MINUTES ?? 0,
    ),
    /** P14: tick cadence for per-repo test schedules; 0 keeps runs on demand. */
    testSchedulerTickMinutes: Number(
      process.env.TEST_SCHEDULER_TICK_MINUTES ?? 5,
    ),
    /** P14: 0 disables scheduled re-sync of the connected repo list. */
    repoSyncIntervalMinutes: Number(
      process.env.REPO_SYNC_INTERVAL_MINUTES ?? 0,
    ),
    pipelineMaxAttempts: Number(process.env.PIPELINE_MAX_ATTEMPTS ?? 3),
    /** P15: autonomous fix loop caps; the loop is always gated by human approval. */
    autoFixEnabled: process.env.AUTO_FIX_ENABLED !== 'false',
    autoFixMaxAttempts: Number(process.env.AUTO_FIX_MAX_ATTEMPTS ?? 2),
    autoFixMaxTurns: Number(process.env.AUTO_FIX_MAX_TURNS ?? 12),
    autoFixMaxCostUsd: Number(process.env.AUTO_FIX_MAX_COST_USD ?? 2),
    autoFixTimeoutMs: Number(process.env.AUTO_FIX_TIMEOUT_MS ?? 20 * 60 * 1000),
    /** 0 keeps recommendations on demand; otherwise refresh on a worker tick. */
    recommendationRefreshMinutes: Number(
      process.env.RECOMMENDATION_REFRESH_MINUTES ?? 0,
    ),
  };
});
