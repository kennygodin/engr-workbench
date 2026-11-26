import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { NotificationsModule } from '../notifications';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';

/** Available to the API (controller) and both workers (event hooks). */
@Module({
  imports: [ActivityModule, NotificationsModule],
  controllers: [AlertsController],
  providers: [AlertsService],
  exports: [AlertsService],
})
export class AlertsModule {}
