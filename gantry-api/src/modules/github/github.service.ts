import { Injectable } from '@nestjs/common';
import { execOrThrow } from '../../common/utils/exec';

export type GithubRepo = {
  fullName: string;
  description: string | null;
  isPrivate: boolean;
  defaultBranch: string;
  language: string | null;
  updatedAt: string;
  url: string;
};

type GhRepoJson = {
  nameWithOwner: string;
  description: string | null;
  isPrivate: boolean;
  defaultBranchRef: { name: string } | null;
  primaryLanguage: { name: string } | null;
  updatedAt: string;
  url: string;
};

const REPO_FIELDS =
  'nameWithOwner,description,isPrivate,defaultBranchRef,primaryLanguage,updatedAt,url';

/**
 * GitHub access through the `gh` CLI, using the signed-in account on this machine.
 * Replaced by a GitHub App with per-repo installs before Gantry runs for other teams.
 */
@Injectable()
export class GithubService {
  async owners(): Promise<string[]> {
    const login = await execOrThrow('gh', ['api', 'user', '--jq', '.login']);
    const orgs = await execOrThrow('gh', [
      'api',
      'user/orgs',
      '--jq',
      '.[].login',
    ]);
    return [login, ...orgs.split('\n').filter(Boolean)];
  }

  async listRepos(owner?: string): Promise<GithubRepo[]> {
    const args = ['repo', 'list'];
    if (owner) args.push(owner);
    args.push('--limit', '200', '--json', REPO_FIELDS);
    const output = await execOrThrow('gh', args);
    return (JSON.parse(output) as GhRepoJson[]).map(toRepo);
  }

  /** Branch names of a repo, default branch first. */
  async listBranches(fullName: string, defaultBranch?: string) {
    const output = await execOrThrow(
      'gh',
      [
        'api',
        `repos/${fullName}/branches?per_page=100`,
        '--paginate',
        '--jq',
        '.[].name',
      ],
      { timeoutMs: 60_000 },
    );
    const names = [...new Set(output.split('\n').filter(Boolean))];
    return names.sort((a, b) =>
      a === defaultBranch ? -1 : b === defaultBranch ? 1 : a.localeCompare(b),
    );
  }

  async viewRepo(fullName: string): Promise<GithubRepo> {
    const output = await execOrThrow('gh', [
      'repo',
      'view',
      fullName,
      '--json',
      REPO_FIELDS,
    ]);
    return toRepo(JSON.parse(output) as GhRepoJson);
  }

  /**
   * A repo created by `gh repo create` is empty: it has no default-branch ref, so
   * cloning with `--branch` fails. Seed a README through the GitHub API first.
   */
  async ensureInitialCommit(fullName: string, description?: string) {
    const branch =
      (
        await execOrThrow('gh', [
          'api',
          `repos/${fullName}`,
          '--jq',
          '.default_branch',
        ])
      ).trim() || 'main';
    try {
      await execOrThrow('gh', [
        'api',
        `repos/${fullName}/contents/README.md`,
        '--jq',
        '.sha',
      ]);
      return branch;
    } catch {
      // No README yet — create the initial commit below.
    }
    const title = fullName.split('/').pop() ?? fullName;
    const readme = `# ${title}\n\n${description ? `${description}\n\n` : ''}Created with Gantry.\n`;
    await execOrThrow('gh', [
      'api',
      `repos/${fullName}/contents/README.md`,
      '-X',
      'PUT',
      '-f',
      'message=Initialize repository',
      '-f',
      `content=${Buffer.from(readme).toString('base64')}`,
      '-f',
      `branch=${branch}`,
    ]);
    return branch;
  }
}

function toRepo(repo: GhRepoJson): GithubRepo {
  return {
    fullName: repo.nameWithOwner,
    description: repo.description || null,
    isPrivate: repo.isPrivate,
    defaultBranch: repo.defaultBranchRef?.name?.trim() || 'main',
    language: repo.primaryLanguage?.name ?? null,
    updatedAt: repo.updatedAt,
    url: repo.url,
  };
}
