import { Module } from '@nestjs/common';
import { AGENT_ADAPTER } from './agent-adapter';
import { ClaudeSdkAdapter } from './claude-sdk.adapter';

/** Swap the adapter here to run another engine (Waya AI, Codex, a customer's agent). */
@Module({
  providers: [
    ClaudeSdkAdapter,
    { provide: AGENT_ADAPTER, useExisting: ClaudeSdkAdapter },
  ],
  exports: [AGENT_ADAPTER],
})
export class AgentsModule {}
