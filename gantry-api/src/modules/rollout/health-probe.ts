import { tail } from '../../common/utils/exec';
import { WorkspacesService } from '../workspaces';

const HEALTH_CHECK_TIMEOUT_MS = 5 * 60 * 1000;

export type HealthProbe = {
  configured: boolean;
  ok: boolean;
  output: string;
};

type HealthTarget = {
  fullName: string;
  healthCheckUrl: string | null;
  healthCheckCommand: string | null;
};

/**
 * Shared health probe (P13) used by the manual check and the rollout gate, so a
 * green gate and a failed-post-deploy check mean exactly the same thing.
 */
export async function probeHealth(
  repo: HealthTarget,
  workspaces: WorkspacesService,
): Promise<HealthProbe> {
  if (repo.healthCheckUrl) {
    try {
      const response = await fetch(repo.healthCheckUrl, {
        signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
      });
      return {
        configured: true,
        ok: response.ok,
        output: `HTTP ${response.status}`,
      };
    } catch (error) {
      return {
        configured: true,
        ok: false,
        output: error instanceof Error ? error.message : String(error),
      };
    }
  }
  if (repo.healthCheckCommand) {
    const result = await workspaces.runShell(
      workspaces.repoPath(repo.fullName),
      repo.healthCheckCommand,
      () => {},
      HEALTH_CHECK_TIMEOUT_MS,
    );
    return {
      configured: true,
      ok: result.code === 0,
      output: tail((result.stdout + result.stderr).trim(), 500),
    };
  }
  return { configured: false, ok: false, output: '' };
}
