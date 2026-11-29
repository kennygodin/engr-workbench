import { afterAll, beforeAll } from 'bun:test';
import { configureApprovals } from './approval-policy';

/** For tests of the four-eyes rules: turns them on for the file, then back off (the default). */
export function withFourEyes() {
  beforeAll(() => configureApprovals({ requireFourEyes: true }));
  afterAll(() => configureApprovals({ requireFourEyes: false }));
}
