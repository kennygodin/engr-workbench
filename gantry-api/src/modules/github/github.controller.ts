import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GithubService } from './github.service';

@ApiTags('github')
@Controller('github')
export class GithubController {
  constructor(private readonly github: GithubService) {}

  @Get('owners')
  owners() {
    return this.github.owners();
  }

  @Get('branches')
  branches(@Query('repo') repo: string, @Query('default') def?: string) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? ''))
      throw new BadRequestException('repo must look like owner/name');
    return this.github.listBranches(repo, def || undefined);
  }

  @Get('repos')
  repos(@Query('owner') owner?: string) {
    return this.github.listRepos(owner || undefined);
  }
}
