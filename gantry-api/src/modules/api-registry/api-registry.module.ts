import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module';
import { ActivityModule } from '../activity';
import { ApiRegistryController } from './api-registry.controller';
import { ApiRegistryService } from './api-registry.service';

@Module({
  imports: [PrismaModule, ActivityModule],
  controllers: [ApiRegistryController],
  providers: [ApiRegistryService],
  exports: [ApiRegistryService],
})
export class ApiRegistryModule {}
