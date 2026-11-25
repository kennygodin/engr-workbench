import { Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { gantryConfig } from '../../config';
import { AGENT_ADAPTER } from './agent-adapter';
import { ClaudeSdkAdapter } from './claude-sdk.adapter';
import { OpenCodeAdapter } from './opencode.adapter';

/** Picks the adapter by the configured driver; the other engine stays behind its flag. */
@Module({
  providers: [
    OpenCodeAdapter,
    ClaudeSdkAdapter,
    {
      provide: AGENT_ADAPTER,
      inject: [gantryConfig.KEY, OpenCodeAdapter, ClaudeSdkAdapter],
      useFactory: (
        config: ConfigType<typeof gantryConfig>,
        opencode: OpenCodeAdapter,
        claude: ClaudeSdkAdapter,
      ) => (config.agentDriver === 'opencode' ? opencode : claude),
    },
  ],
  exports: [AGENT_ADAPTER],
})
export class AgentsModule {}
