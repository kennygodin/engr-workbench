import { Global, Module } from '@nestjs/common';
import { AlertsModule } from '../alerts';
import { NotificationsModule } from '../notifications';
import { RunEventsService } from './run-events.service';
import { RunStateService } from './run-state.service';

/** Shared by the API and the worker. */
@Global()
@Module({
  imports: [AlertsModule, NotificationsModule],
  providers: [RunEventsService, RunStateService],
  exports: [RunEventsService, RunStateService],
})
export class EventsModule {}
