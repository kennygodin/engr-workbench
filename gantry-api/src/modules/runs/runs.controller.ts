import {
  Body,
  Controller,
  Delete,
  Get,
  MessageEvent,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Sse,
  Headers,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { interval, map, merge, type Observable } from 'rxjs';
import { RunEventsService, RunEventsStream } from '../events';
import { PreviewService } from '../preview';
import {
  ApproveDto,
  CreateChangeRunDto,
  EditDiffDto,
  EditPlanDto,
  FunctionUpdateDto,
  RevisePlanDto,
  StartPreviewDto,
} from './runs.dto';
import { RunsService } from './runs.service';

@ApiTags('runs')
@Controller('runs')
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly events: RunEventsService,
    private readonly stream: RunEventsStream,
    private readonly preview: PreviewService,
  ) {}

  @Get()
  list(@Query('repoId') repoId?: string, @Query('moduleId') moduleId?: string) {
    return this.runs.list({
      repoId: repoId || undefined,
      moduleId: moduleId || undefined,
    });
  }

  @Post()
  create(@Body() dto: CreateChangeRunDto) {
    return this.runs.createChange(dto);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.runs.get(id);
  }

  @Get(':id/events/history')
  history(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('after') after?: string,
  ) {
    return this.events.list(id, /^\d+$/.test(after ?? '') ? after : undefined);
  }

  /** Live log: stored events first, then new ones as they happen. Resume with ?after=<last id>. */
  @Sse(':id/events')
  live(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('after') after?: string,
    @Headers('last-event-id') lastEventId?: string,
  ): Observable<MessageEvent> {
    // A reconnecting EventSource sends Last-Event-ID; honour it so only new events replay.
    const resume = [after, lastEventId].find((value) =>
      /^\d+$/.test(value ?? ''),
    );
    const events = this.stream.stream(id, resume).pipe(
      map((event): MessageEvent => ({
        id: event.id,
        type: 'run-event',
        data: event,
      })),
    );
    const heartbeat = interval(15_000).pipe(
      map((): MessageEvent => ({ type: 'ping', data: '' })),
    );
    return merge(events, heartbeat);
  }

  /** Structured "update a function" (P17): builds a scoped change run. */
  @Post('function-update')
  functionUpdate(@Body() dto: FunctionUpdateDto) {
    return this.runs.createFunctionUpdate(dto);
  }

  /** In-place edits before the approval gate (P17). */
  @Patch(':id/plan')
  editPlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditPlanDto) {
    return this.runs.editPlan(id, dto);
  }

  @Patch(':id/diff')
  editDiff(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditDiffDto) {
    return this.runs.editDiff(id, dto);
  }

  @Post(':id/plan/approve')
  approvePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveDto) {
    return this.runs.approvePlan(id, dto);
  }

  @Post(':id/plan/revise')
  revisePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevisePlanDto,
  ) {
    return this.runs.revisePlan(id, dto.feedback);
  }

  @Post(':id/change/approve')
  approveChange(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveDto,
  ) {
    return this.runs.approveChange(id, dto);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.runs.cancel(id);
  }

  @Post(':id/retry')
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.runs.retry(id);
  }

  /** Preview environment (P4): start the repo's preview command for this run. */
  @Post(':id/preview')
  startPreview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartPreviewDto,
  ) {
    return this.preview.start(id, dto);
  }

  @Get(':id/preview')
  getPreview(@Param('id', ParseUUIDPipe) id: string) {
    return this.preview.get(id);
  }

  @Delete(':id/preview')
  stopPreview(@Param('id', ParseUUIDPipe) id: string) {
    return this.preview.stop(id);
  }
}
