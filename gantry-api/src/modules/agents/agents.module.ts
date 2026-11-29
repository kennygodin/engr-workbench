import { Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { AGENT_ADAPTER, type AgentEngine } from './agent-adapter';
import { ClaudeSdkEngine } from './claude-sdk.engine';
import { OpenCodeEngine } from './opencode.engine';
import { ResilientAgent } from './resilient-agent';

/**
 * Picks the engine by AGENT_DRIVER and wraps it with the shared retry behaviour. Adding an
 * engine means one class implementing AgentEngine and one entry here; the pipeline only
 * ever sees AGENT_ADAPTER. Which model runs (free, Anthropic, Waya) is AGENT_MODEL_*.
 */
@Module({
  providers: [
    OpenCodeEngine,
    ClaudeSdkEngine,
    {
      provide: AGENT_ADAPTER,
      inject: [gantryConfig.KEY, OpenCodeEngine, ClaudeSdkEngine],
      useFactory: (
        config: ConfigType<typeof gantryConfig>,
        opencode: OpenCodeEngine,
        claude: ClaudeSdkEngine,
      ) => {
        const engines: Record<string, AgentEngine> = { opencode, claude };
        return new ResilientAgent(engines[config.agent.driver] ?? opencode);
      },
    },
  ],
  exports: [AGENT_ADAPTER],
})
export class AgentsModule {}
