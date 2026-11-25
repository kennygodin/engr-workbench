import { Controller, Get, Query } from '@nestjs/common';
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

  @Get('repos')
  repos(@Query('owner') owner?: string) {
    return this.github.listRepos(owner || undefined);
  }
}
