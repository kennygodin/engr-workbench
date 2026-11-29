import { PROJECT_TYPES, type ProjectType } from './templates';

/** A change run whose `scope` is `{ scaffold: 'frontend' | 'backend' }` writes a fixed template. */
export function scaffoldType(scope: unknown): ProjectType | null {
  const value = (scope as { scaffold?: unknown } | null)?.scaffold;
  return PROJECT_TYPES.find((type) => type === value) ?? null;
}
