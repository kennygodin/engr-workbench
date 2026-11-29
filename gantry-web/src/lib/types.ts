/** Shapes returned by gantry-api. Replace with the generated OpenAPI client later. */

export type RepoStatus =
  "pending" | "cloning" | "indexing" | "ready" | "failed";
export type ModuleHealth = "good" | "warning" | "critical" | "unknown";
export type RunKind = "index" | "change" | "rebuild" | "generate";
export type RunStatus =
  | "queued"
  | "indexing"
  | "generating"
  | "planning"
  | "awaiting_plan_approval"
  | "making"
  | "checking"
  | "verifying"
  | "awaiting_change_approval"
  | "opening_pr"
  | "pr_opened"
  | "completed"
  | "failed"
  | "cancelled";
export type StepRole =
  | "index"
  | "generate"
  | "plan"
  | "maker"
  | "checker"
  | "verify"
  | "pr"
  | "deploy";
export type StepStatus = "running" | "succeeded" | "failed";

export type Repo = {
  id: string;
  fullName: string;
  url: string;
  defaultBranch: string;
  workingBranch: string;
  /** Folder the repo was added from, if any. */
  sourcePath: string | null;
  /** No GitHub remote: no pull request, the branch is pushed back to sourcePath. */
  localOnly: boolean;
  status: RepoStatus;
  error: string | null;
  language: string | null;
  frameworks: string[];
  installCommand: string | null;
  buildCommand: string | null;
  testCommand: string | null;
  deployCommand: string | null;
  deployEnvironment: string | null;
  rollbackCommand: string | null;
  autoDeployEnabled: boolean;
  autoDeployEnvironment: string | null;
  autoDeployApprovedBy: string | null;
  autoDeployApprovedAt: string | null;
  rolloutHealthGate: boolean;
  autoRollbackEnabled: boolean;
  healthCheckUrl: string | null;
  healthCheckCommand: string | null;
  lastHealthAt: string | null;
  lastHealthStatus: string | null;
  lastHealthOutput: string | null;
  runtimeCheckUrl: string | null;
  runtimeCheckEnabled: boolean;
  testScheduleEnabled: boolean;
  testScheduleIntervalMinutes: number;
  lastTestAt: string | null;
  lastTestStatus: string | null;
  lastDeployAt: string | null;
  lastDeployStatus: string | null;
  lastDeployOutput: string | null;
  previewCommand: string | null;
  previewPort: number | null;
  lastIndexedSha: string | null;
  lastIndexedAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { modules: number; runs?: number };
  runs?: Run[];
};

/** Configuration and live readiness of automated rollouts (P13). */
export type RolloutStatus = {
  repoId: string;
  enabled: boolean;
  environment: string | null;
  healthGate: boolean;
  autoRollback: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalValid: boolean;
  gateStatus: SecurityGateStatus;
  blockers: string[];
  ready: boolean;
};

/** A recorded rollout or rollback (P10). */
export type Deployment = {
  id: string;
  repoId: string;
  runId: string | null;
  kind: "deploy" | "rollback" | string;
  status: "running" | "ok" | "failed" | string;
  environment: string | null;
  command: string;
  sha: string | null;
  previousSha: string | null;
  output: string | null;
  actor: string;
  approvedBy: string | null;
  override: boolean;
  reason: string | null;
  createdAt: string;
  finishedAt: string | null;
  rolledBackAt: string | null;
};

/** Scheduled full-suite runs and the accepted regression baseline (P14). */
export type TestRunStatus =
  "pending" | "running" | "passed" | "failed" | "error" | string;
export type TestRunTrigger = "manual" | "scheduled" | string;
export type RegressionVerdict = "improved" | "regressed" | "unchanged";

export type RegressionDiff = {
  coverageDelta: number | null;
  passedDelta: number;
  failedDelta: number;
  totalDelta: number;
  addedFailures: string[];
  resolvedFailures: string[];
  verdict: RegressionVerdict;
  summary: string;
};

export type TestMetrics = {
  coveragePercent: number | null;
  testsTotal: number | null;
  testsPassed: number | null;
  testsFailed: number | null;
  failingTests: string[];
};

export type TestSuiteRun = TestMetrics & {
  id: string;
  repoId: string;
  status: TestRunStatus;
  trigger: TestRunTrigger;
  command: string;
  actor: string;
  output: string | null;
  error: string | null;
  sha: string | null;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
};

export type TestBaseline = TestMetrics & {
  id: string;
  runId: string;
  sha: string | null;
  actor: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TestSchedule = {
  enabled: boolean;
  intervalMinutes: number;
  command: string | null;
  lastTestAt: string | null;
  lastTestStatus: string | null;
};

export type TestSuiteOverview = {
  repoId: string;
  schedule: TestSchedule;
  runs: TestSuiteRun[];
  baseline: TestBaseline | null;
  latestDiff: RegressionDiff;
};

export type Recommendation = {
  id: string;
  repoId: string;
  source: string;
  kind: string;
  title: string;
  detail: string;
  severity: "info" | "warning" | "critical" | string;
  score: number;
  autoFixable: boolean;
  entityType: string;
  entityId: string | null;
  dedupeKey: string;
  status: "open" | "accepted" | "dismissed";
  createdAt: string;
  updatedAt: string;
};

export type AutoFixRun = {
  id: string;
  repoId: string;
  recommendationId: string;
  runId: string | null;
  status: "pending" | "running" | "awaiting_approval" | "completed" | "failed";
  attempt: number;
  maxAttempts: number;
  turns: number;
  maxTurns: number;
  costUsd: string;
  maxCostUsd: string;
  elapsedMs: number;
  maxDurationMs: number;
  branch: string | null;
  baseSha: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  checkerApproved: boolean;
  verifyPassed: boolean | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  recommendation: {
    title: string;
    source: string;
    severity: string;
  } | null;
};

export type AutoFixPolicy = {
  enabled: boolean;
  repoOptIn: boolean;
  defaultBranch: string;
  pipelineMaxAttempts: number;
  maxAttempts: number;
  maxTurns: number;
  maxCostUsd: number;
  timeoutMs: number;
};

export type AutonomyOverview = {
  repoId: string;
  policy: AutoFixPolicy;
  recommendations: Recommendation[];
  autoFixRuns: AutoFixRun[];
};

/** First-class requirements and documents with generation runs (P16). */
export type RequirementStatus = "draft" | "approved" | "implemented" | string;
export type Requirement = {
  id: string;
  repoId: string;
  moduleId: string | null;
  key: string;
  title: string;
  body: string;
  story: string | null;
  acceptanceCriteria: string[];
  status: RequirementStatus;
  source: "manual" | "generated" | string;
  generatedByRunId: string | null;
  actor: string;
  createdAt: string;
  updatedAt: string;
  module?: { name: string } | null;
};

export type Document = {
  id: string;
  repoId: string;
  moduleId: string | null;
  requirementId: string | null;
  generatedByRunId: string | null;
  kind: string;
  title: string;
  content: string;
  actor: string;
  createdAt: string;
  updatedAt: string;
  module?: { name: string } | null;
};

export type RequirementsOverview = {
  requirements: Requirement[];
  documents: Document[];
};

export type Feature = {
  id: string;
  moduleId: string;
  slug: string;
  name: string;
  description: string;
  userStories: string[];
  createdAt: string;
};
export type ApiKind = "internal" | "third_party" | string;
export type ApiAuth =
  "none" | "api_key" | "oauth2" | "bearer" | "basic" | "mtls";
export type ApiProvider = {
  id: string;
  repoId: string;
  slug: string;
  name: string;
  auth: ApiAuth | string;
  owner: string | null;
  docsUrl: string | null;
  description: string | null;
  actor: string;
  createdAt: string;
  updatedAt: string;
  endpointCount: number;
};
export type RegistryEndpoint = {
  id: string;
  moduleId: string;
  slug: string;
  method: string;
  path: string;
  description: string;
  kind: ApiKind;
  notes: string | null;
  providerId: string | null;
  provider: Pick<ApiProvider, "id" | "name" | "slug"> | null;
  module: { id: string; name: string; slug: string };
  createdAt: string;
};
export type ApiRegistryOverview = {
  providers: ApiProvider[];
  endpoints: RegistryEndpoint[];
  summary: {
    total: number;
    internal: number;
    thirdParty: number;
    linked: number;
    unlinked: number;
  };
};
export type ApiSuggestion = {
  endpointId: string;
  method: string;
  path: string;
  currentKind: ApiKind;
  suggestedKind: ApiKind;
  providerSlug: string | null;
  providerName: string | null;
  reason: string;
  needsProvider: boolean;
};
export type Endpoint = {
  id: string;
  moduleId: string;
  slug: string;
  method: string;
  path: string;
  description: string;
  kind: ApiKind;
  notes: string | null;
  providerId: string | null;
  createdAt: string;
};
export type TestResult = {
  id: string;
  testCaseId: string;
  runId: string | null;
  status: "pass" | "fail" | "skipped" | string;
  output: string | null;
  createdAt: string;
};
export type TestCase = {
  id: string;
  moduleId: string;
  slug: string;
  name: string;
  description: string;
  /** "manual" or "index" (read from the repo's test files). */
  source: string;
  createdAt: string;
  results: TestResult[];
};
export type ActivityEntry = {
  id: string;
  repoId: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  createdAt: string;
};
export type Screen = {
  id: string;
  moduleId: string;
  slug: string;
  name: string;
  path: string;
  title: string | null;
  description: string | null;
  createdAt: string;
};

/** Editable first-class row behind the module story/criteria editor (P17). */
export type CatalogItem = {
  id: string;
  moduleId: string;
  text: string;
  source: string;
  position: number;
  actor: string;
  createdAt: string;
  updatedAt: string;
};

export type Module = {
  id: string;
  repoId: string;
  slug: string;
  name: string;
  summary: string;
  paths: string[];
  health: ModuleHealth;
  healthNote: string | null;
  features: Feature[];
  endpoints: Endpoint[];
  testFiles: string[];
  version: number;
  isDeleted: boolean;
  userStories: string[];
  acceptanceCriteria: string[];
  stories?: CatalogItem[];
  criteria?: CatalogItem[];
  screens?: Screen[];
  testCases?: TestCase[];
  createdAt: string;
  repo?: Repo;
  runs?: Run[];
};

export type ModuleVersion = {
  id: string;
  moduleId: string;
  version: number;
  name: string;
  summary: string;
  paths: string[];
  health: ModuleHealth;
  healthNote: string | null;
  features: unknown;
  endpoints: unknown;
  testFiles: string[];
  userStories: string[];
  acceptanceCriteria: string[];
  createdAt: string;
};

export type ListChange = { added: string[]; removed: string[] };
export type FieldChange = { before: string; after: string };

export type VersionDiff = {
  from: number;
  to: number;
  fields: Partial<
    Record<"name" | "summary" | "health" | "healthNote", FieldChange>
  >;
  lists: {
    userStories: ListChange;
    acceptanceCriteria: ListChange;
    paths: ListChange;
    testFiles: ListChange;
    features: ListChange;
    endpoints: ListChange;
  };
  changeCount: number;
};

export type Plan = {
  summary: string;
  steps: { title: string; detail: string; files: string[] }[];
  filesToTouch: string[];
  acceptanceCriteria: string[];
  risks: string[];
};

export type CheckerVerdict = {
  verdict: "approve" | "reject";
  summary: string;
  comments: {
    file: string;
    line: number | null;
    severity: "blocker" | "suggestion";
    comment: string;
  }[];
};

export type RunStep = {
  id: string;
  runId: string;
  role: StepRole;
  attempt: number;
  status: StepStatus;
  summary: string | null;
  output: unknown;
  costUsd: string;
  startedAt: string;
  finishedAt: string | null;
};

export type Run = {
  id: string;
  repoId: string;
  moduleId: string | null;
  kind: RunKind;
  prompt: string | null;
  scope?: { moduleId?: string; featureId?: string; actor?: string } | null;
  status: RunStatus;
  branch: string | null;
  baseSha: string | null;
  /** Set when the change targets a branch other than the repo's working branch. */
  baseBranch: string | null;
  plan: Plan | null;
  planFeedback: string | null;
  planEditedBy: string | null;
  planEditedAt: string | null;
  checkerVerdict: CheckerVerdict | null;
  diff: string | null;
  diffEditedBy: string | null;
  diffEditedAt: string | null;
  verifyPassed: boolean | null;
  verifyOutput: string | null;
  attempt: number;
  prUrl: string | null;
  prMergedAt: string | null;
  prMergedBy: string | null;
  previewUrl: string | null;
  previewStatus: string | null;
  previewPort: number | null;
  previewOutput: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  planApprovedAt: string | null;
  changeApprovedAt: string | null;
  costUsd: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  repo?: Partial<Repo> & { fullName: string };
  module?: (Partial<Module> & { name: string }) | null;
  steps?: RunStep[];
};

export type RunEvent = {
  id: string;
  runId: string;
  stepId: string | null;
  type: "status" | "step" | "text" | "tool" | "log" | "error" | "cost" | string;
  message: string;
  data: Record<string, unknown> | null;
  at: string;
};

export type GithubRepo = {
  fullName: string;
  description: string | null;
  isPrivate: boolean;
  defaultBranch: string;
  language: string | null;
  updatedAt: string;
  url: string;
};

export type AuditItem = {
  id: string;
  index: number;
  title: string;
  status: ModuleHealth;
  score: number;
  recommendation: string;
  evidence: string;
  createdAt: string;
};

export type AuditReport = {
  id: string;
  repoId: string;
  summary: string | null;
  /** Set when the audit job failed. */
  error: string | null;
  createdAt: string;
  items: AuditItem[];
};

export type SecuritySeverity = "critical" | "high" | "medium" | "low" | "info";

export type SecurityCategory = "secret" | "sast" | "dependency" | "config";

export type SecurityReportKind = "static" | "runtime" | string;

export type SecurityFinding = {
  id: string;
  reportId: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  title: string;
  description: string | null;
  file: string | null;
  line: number | null;
  evidence: string | null;
  recommendation: string | null;
  ignored: boolean;
  ignoredAt: string | null;
  createdAt: string;
};

export type SecurityReport = {
  id: string;
  repoId: string;
  kind: SecurityReportKind;
  targetUrl: string | null;
  status: "pending" | "scanning" | "completed" | "failed";
  summary: string | null;
  scannedSha: string | null;
  error: string | null;
  createdAt: string;
  findings: SecurityFinding[];
};

export type AlertTrigger =
  | "run_failed"
  | "verify_failed"
  | "health_down"
  | "critical_finding"
  | "test_failed"
  | "test_regression"
  | "any"
  | string;

export type AlertSeverity = "info" | "warning" | "critical" | string;

export type AlertChannel = "in_app" | "slack" | string;

export type AlertRule = {
  id: string;
  repoId: string;
  name: string;
  trigger: AlertTrigger;
  severity: AlertSeverity;
  channels: AlertChannel[];
  cooldownMinutes: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Alert = {
  id: string;
  repoId: string;
  ruleId: string | null;
  trigger: AlertTrigger;
  severity: AlertSeverity;
  title: string;
  summary: string;
  entityType: string;
  entityId: string;
  dedupeKey: string;
  channels: AlertChannel[];
  status: "open" | "resolved" | string;
  data: Record<string, unknown> | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type SecurityGateStatus = {
  allowed: boolean;
  code:
    | "allowed"
    | "no_scan"
    | "scan_in_progress"
    | "scan_failed"
    | "findings"
    | string;
  reason: string;
  blockingCount: number;
  report: {
    id: string;
    status: string;
    createdAt: string;
    scannedSha: string | null;
    summary: string | null;
  } | null;
};
