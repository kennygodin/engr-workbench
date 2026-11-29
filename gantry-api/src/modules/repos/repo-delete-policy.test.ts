import { describe, expect, it } from 'bun:test';
import { deleteBlocker } from './repo-delete-policy';

describe('deleteBlocker', () => {
  it('allows a repo with no runs, finished runs and runs waiting for approval', () => {
    expect(deleteBlocker([])).toBeNull();
    expect(
      deleteBlocker([
        { id: 'aaaaaaaa-1', status: 'completed' },
        { id: 'bbbbbbbb-2', status: 'failed' },
        { id: 'cccccccc-3', status: 'cancelled' },
        { id: 'dddddddd-4', status: 'pr_opened' },
        { id: 'eeeeeeee-5', status: 'awaiting_plan_approval' },
        { id: 'ffffffff-6', status: 'awaiting_change_approval' },
      ]),
    ).toBeNull();
  });

  it('blocks while a job is running and names the runs', () => {
    const message = deleteBlocker([
      { id: 'aaaaaaaa-1', status: 'making' },
      { id: 'bbbbbbbb-2', status: 'completed' },
      { id: 'cccccccc-3', status: 'indexing' },
    ]);
    expect(message).toContain('2 runs are still working');
    expect(message).toContain('aaaaaaaa');
    expect(message).toContain('cccccccc');
    expect(message).not.toContain('bbbbbbbb');
  });
});
