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
}

function toRepo(repo: GhRepoJson): GithubRepo {
  return {
    fullName: repo.nameWithOwner,
    description: repo.description || null,
    isPrivate: repo.isPrivate,
    defaultBranch: repo.defaultBranchRef?.name ?? 'main',
    language: repo.primaryLanguage?.name ?? null,
    updatedAt: repo.updatedAt,
    url: repo.url,
  };
}
