import Joi from 'joi';

const envSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(4100),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace')
    .default('info'),
  SWAGGER_ENABLED: Joi.boolean().default(false),
  /** P19: accounts are seeded from this JSON array; passwords never live in the repo. */
  AUTH_BOOTSTRAP_USERS: Joi.string().allow('').optional(),
  /** P19: audited four-eyes overrides are only available when explicitly enabled. */
  AUTH_DEMO_MODE: Joi.boolean().default(false),
  REQUIRE_FOUR_EYES: Joi.boolean().default(false),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),
  GANTRY_DATA_DIR: Joi.string().default('~/.gantry'),
  ANTHROPIC_API_KEY: Joi.string().allow('').optional(),
  AGENT_DRIVER: Joi.string().valid('opencode', 'claude').default('opencode'),
  AGENT_MODEL: Joi.string().default('claude-opus-5-5'),
  AGENT_MODEL_INDEX: Joi.string().default('opencode/deepseek-v4.1-flash-free'),
  AGENT_MODEL_PLAN: Joi.string().default('opencode/tidepool-alpha-free'),
  AGENT_MODEL_MAKER: Joi.string().default('opencode/deepseek-v4.1-flash-free'),
  AGENT_MODEL_CHECKER: Joi.string().default('opencode/tidepool-alpha-free'),
  AGENT_MODEL_AUDIT: Joi.string().default('opencode/tidepool-alpha-free'),
  OPENCODE_BIN: Joi.string().default('opencode'),
  SLACK_WEBHOOK_URL: Joi.string().uri().optional(),
  SECURITY_GATE_MIN_SEVERITY: Joi.string()
    .valid('info', 'low', 'medium', 'high', 'critical')
    .default('critical'),
  SECURITY_GATE_REQUIRE_SCAN: Joi.boolean().default(false),
  RUNTIME_SECURITY_INTERVAL_MINUTES: Joi.number()
    .integer()
    .min(0)
    .max(1440)
    .default(0),
  TEST_SCHEDULER_TICK_MINUTES: Joi.number()
    .integer()
    .min(0)
    .max(1440)
    .default(5),
  REPO_SYNC_INTERVAL_MINUTES: Joi.number()
    .integer()
    .min(0)
    .max(1440)
    .default(0),
  AGENT_MAX_TURNS: Joi.number().integer().min(5).max(500).default(80),
  AGENT_MAX_BUDGET_USD: Joi.number().min(0.1).max(100).default(5),
  AGENT_TIMEOUT_MS: Joi.number().integer().min(60000).default(1200000),
  PIPELINE_MAX_ATTEMPTS: Joi.number().integer().min(1).max(5).default(3),
  AUTO_FIX_ENABLED: Joi.boolean().default(true),
  AUTO_FIX_MAX_ATTEMPTS: Joi.number().integer().min(1).max(5).default(2),
  AUTO_FIX_MAX_TURNS: Joi.number().integer().min(1).max(100).default(12),
  AUTO_FIX_MAX_COST_USD: Joi.number().min(0).max(100).default(2),
  AUTO_FIX_TIMEOUT_MS: Joi.number().integer().min(60000).default(1200000),
  RECOMMENDATION_REFRESH_MINUTES: Joi.number()
    .integer()
    .min(0)
    .max(1440)
    .default(0),
});

export function validateEnv(env: Record<string, unknown>) {
  const { error, value } = envSchema.validate(env, {
    allowUnknown: true,
    abortEarly: false,
  });
  if (error) {
    throw new Error(`Environment validation failed: ${error.message}`);
  }
  return value as Record<string, unknown>;
}
