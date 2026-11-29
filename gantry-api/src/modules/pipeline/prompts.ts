import type { CheckerOutput, PlanOutput } from '../agents';

export type ModuleContext = {
  name: string;
  summary: string;
  paths: string[];
  features: unknown;
  endpoints: unknown;
  testFiles: string[];
};

export type RepoContext = {
  fullName: string;
  language: string | null;
  frameworks: string[];
  testCommand: string | null;
  buildCommand: string | null;
};

export const INDEX_INSTRUCTIONS = `You are the Gantry indexer. You map a repository so engineers and other agents can find their way around it.
Work quickly: list the tree, read manifests, entry points, routers and a few representative files per area. Do not read every file.
Do not modify anything.`;

export const REBUILD_INSTRUCTIONS = `You are the Gantry indexer performing a scoped rebuild. Read only what is needed for the requested module (or one feature of it). Do not modify anything.
Return exactly one module in the index output, with the same name as the requested module. Do not include other modules.`;

/** Re-index just one module or feature, leaving the rest of the catalog alone. */
export function rebuildPrompt(
  fullName: string,
  moduleName: string,
  featureName?: string,
) {
  const scope = featureName
    ? `only the feature "${featureName}" of module "${moduleName}"`
    : `only module "${moduleName}"`;
  return `Rebuild the catalog entry for ${scope} in ${fullName} (current directory).
Read the code that implements this scope and return exactly one module named "${moduleName}" with:
- summary, paths, features (with user stories), endpoints, testFiles, health and a one-sentence healthNote
- install/build/test commands detected from manifests (use null when absent)
${featureName ? `Make the first feature named "${featureName}" the authoritative description of that feature; keep any other features you can confirm.` : ''}
Do not invent routes or tests that are not in the repository. Do not return other modules.`;
}

export function indexPrompt(fullName: string, overview?: string) {
  return `Index the repository ${fullName} in the current directory.
${overview ? `\nHere is the repository layout and its manifests, already collected for you. Start from this; open only the files you need to confirm routes, features and tests.\n\n<overview>\n${overview}\n</overview>\n` : ''}
Group the code into 3 to 15 functional modules. Prefer business areas (Authentication, KYC, Payouts, Notifications) over technical layers. A shared or core area can be its own module.

For each module give:
- paths: folders or files relative to the repo root
- summary: what it does
- features, each with user stories written as "As a <role>, I can <action>"
- endpoints: HTTP routes it serves (method + path). For a frontend, list the pages/routes it renders with method ROUTE.
- acceptanceCriteria: 3 to 6 checkable statements the module must satisfy ("Rejects a transfer above the daily limit")
- screens: only for a frontend module, each page or screen it renders, with its route path (or file when there is no route), a title and a one-line description. Omit it for a backend module.
- testFiles: test files covering it, as paths relative to the repo root ([] if none). List real files only.
- health: good (coherent and tested), warning (no tests, or notable smells), critical (obvious bugs or security problems), with a one-sentence note

Also detect the exact install, build and unit test commands from the package manifests and lockfiles (for example "bun install", "bun run build", "bun run test", "./mvnw test"). Give the command a person types in the repo root (for example "npm test", "npm run build", "npm ci"), never the body of a package.json script (not "jest" or "nest build"). Use null when a command does not exist. Never invent scripts that are not defined.`;
}

export const PLAN_INSTRUCTIONS = `You are the Gantry planner. You read code and produce a concrete, minimal implementation plan for a requested change.
You never modify files. Your plan is reviewed by a person before any code is written, and later used by an independent checker as the definition of done.`;

export function planPrompt(input: {
  request: string;
  repo: RepoContext;
  module: ModuleContext | null;
  feedback: string | null;
  previousPlan: PlanOutput | null;
}) {
  return `Plan this change to ${input.repo.fullName}:

<request>
${input.request}
</request>

${input.module ? moduleBlock(input.module) : 'No module was selected; find the relevant code yourself.'}

${repoBlock(input.repo)}
${input.previousPlan && input.feedback ? `\nA person reviewed your previous plan and asked for changes.\n<previous_plan>\n${JSON.stringify(input.previousPlan, null, 2)}\n</previous_plan>\n<feedback>\n${input.feedback}\n</feedback>\n` : ''}
Read the relevant code first. Then return:
- summary of the change
- ordered steps, each naming the files it touches
- filesToTouch
- acceptanceCriteria: specific, checkable statements (behaviour, tests added or updated, nothing else broken)
- risks`;
}

export const MAKER_INSTRUCTIONS = `You are the Gantry maker. You implement an approved plan in the current git worktree.
Rules:
- Stay inside the current directory. Make only the changes the plan needs, in the codebase's existing style.
- Add or update tests for the behaviour you change.
- Never run git commit, git push, or change git config or remotes. Gantry commits for you.
- Never print, read or write secrets (.env files, keys, tokens).
- When finished, reply with a short summary of what you changed and anything left undone.`;

export function makerPrompt(input: {
  request: string;
  plan: PlanOutput;
  repo: RepoContext;
  module: ModuleContext | null;
  attempt: number;
  feedback: string | null;
}) {
  return `Implement this approved plan for ${input.repo.fullName}.

<request>
${input.request}
</request>

<plan>
${JSON.stringify(input.plan, null, 2)}
</plan>

${input.module ? moduleBlock(input.module) : ''}

${repoBlock(input.repo)}
${input.repo.testCommand ? `Run the relevant tests with \`${input.repo.testCommand}\` (or a narrower variant) before you finish.` : ''}
${input.attempt > 1 && input.feedback ? `\nThis is attempt ${input.attempt}. Your earlier changes are already in the worktree. Fix these problems:\n<feedback>\n${input.feedback}\n</feedback>` : ''}`;
}

export const CHECKER_INSTRUCTIONS = `You are the Gantry checker: an independent reviewer. You did not write this change and you do not trust it.
Review the diff against the request and the plan's acceptance criteria. Read surrounding code when you need context. You never modify files.
Reject when any acceptance criterion is unmet, or the change has a correctness bug, a security problem, missing tests for changed behaviour, or edits unrelated to the request. Mark those comments as blockers.
Style nits are suggestions and never cause a rejection. Cite file and line for every comment.
You cannot run commands. Gantry runs the build and tests after your review, so judge test-related criteria by reading the tests, and do not mention that you could not run them.`;

export function checkerPrompt(input: {
  request: string;
  plan: PlanOutput;
  module: ModuleContext | null;
  diffStat: string;
  diff: string;
}) {
  return `Review this change.

<request>
${input.request}
</request>

<acceptance_criteria>
${input.plan.acceptanceCriteria.map((c) => `- ${c}`).join('\n')}
</acceptance_criteria>

${input.module ? moduleBlock(input.module) : ''}

<diff_stat>
${input.diffStat}
</diff_stat>

<diff>
${input.diff}
</diff>

The working tree in the current directory contains the change, so you can read full files.`;
}

/** Feedback for the maker's next attempt. */
export function checkerFeedback(verdict: CheckerOutput) {
  const blockers = verdict.comments.filter((c) => c.severity === 'blocker');
  return [
    `The checker rejected the change: ${verdict.summary}`,
    ...blockers.map(
      (c) => `- ${c.file}${c.line ? `:${c.line}` : ''}: ${c.comment}`,
    ),
  ].join('\n');
}

export function prBody(input: {
  runId: string;
  request: string;
  plan: PlanOutput;
  checker: CheckerOutput | null;
  verifyPassed: boolean | null;
  verifyCommand: string | null;
}) {
  const verify =
    input.verifyPassed === null
      ? 'No test command configured.'
      : `\`${input.verifyCommand}\` ${input.verifyPassed ? 'passed' : 'failed'}.`;
  return `## Request
${input.request}

## Summary
${input.plan.summary}

## Acceptance criteria
${input.plan.acceptanceCriteria.map((c) => `- [x] ${c}`).join('\n')}

## Checks
- Checker: ${input.checker ? `${input.checker.verdict} — ${input.checker.summary}` : 'not run'}
- Tests: ${verify}

---
Opened by Gantry (run \`${input.runId}\`). Reviewed and approved by a person before this PR was opened.`;
}

export const GENERATION_INSTRUCTIONS = `You are the Gantry requirements writer. You read the repository and its indexed catalog and turn them into detailed, checkable requirements and product documents.
You never modify files, run commands that change files, commit, push or open a PR. A person reviews and edits what you write in Gantry.`;

export type GenerationInput = {
  repo: RepoContext;
  module: (ModuleContext & { userStories?: string[] }) | null;
  mode: string;
  requirement: {
    key: string;
    title: string;
    body: string;
    story: string | null;
    acceptanceCriteria: string[];
  } | null;
  existing: Array<{ key: string; title: string }>;
};

/** Read-only prompt for P16 generation runs; the output is stored as DB rows. */
export function generationPrompt(input: GenerationInput) {
  const focus =
    input.mode === 'documentation'
      ? 'Write product documentation based on the catalog and existing requirements. Put detailed prose in `documents`; leave `requirements` empty.'
      : input.mode === 'both'
        ? 'Write both detailed requirements and product documentation.'
        : 'Write detailed requirements. Put the work in `requirements`; add a concise requirements document only when useful.';
  const stories = (input.module?.userStories ?? []).map(
    (story) => `- ${story}`,
  );
  return `Generate ${input.mode} for ${input.repo.fullName} from the current directory (current default branch).
${input.module ? `\n${moduleBlock(input.module)}\n` : 'No module was selected; cover the repository as a whole.'}
${stories.length ? `\nIndexed user stories (link by returning the exact text):\n${stories.join('\n')}\n` : ''}
${input.requirement ? `\nElaborate this existing requirement:\n${JSON.stringify(input.requirement, null, 2)}\n` : ''}
${input.existing.length ? `\nRequirements already recorded (do not duplicate):\n${input.existing.map((item) => `- ${item.key}: ${item.title}`).join('\n')}\n` : ''}
${repoBlock(input.repo)}

Read the relevant code and manifests first. ${focus}
Every requirement needs a title, detailed body (behaviour, constraints, edge cases) and checkable acceptance criteria. Use an empty string for an unknown key or story. Do not invent endpoints, tests or features that are not in the repository. Return only the JSON object.`;
}

function moduleBlock(module: ModuleContext) {
  return `<module name="${module.name}">
${module.summary}
Paths: ${module.paths.join(', ')}
Features: ${JSON.stringify(module.features)}
Endpoints: ${JSON.stringify(module.endpoints)}
Tests: ${module.testFiles.join(', ') || 'none'}
</module>`;
}

function repoBlock(repo: RepoContext) {
  return `Repo: ${repo.fullName} (${[repo.language, ...repo.frameworks].filter(Boolean).join(', ')})
Build: ${repo.buildCommand ?? 'none'} · Test: ${repo.testCommand ?? 'none'}`;
}
