import { describe, expect, it } from 'bun:test';
import { evaluateApproval, normalizeRole } from './approval-policy';
import { withFourEyes } from './four-eyes.test-util';

withFourEyes();

describe('four-eyes approval policy', () => {
  it('lets a checker approve somebody else without an override', () => {
    expect(
      evaluateApproval({
        requester: 'maker',
        approver: 'checker',
        approverRole: 'checker',
      }),
    ).toEqual({ allowed: true, overrideApplied: false });
  });

  it('lets an admin approve somebody else', () => {
    expect(
      evaluateApproval({
        requester: 'maker',
        approver: 'admin',
        approverRole: 'admin',
      }).allowed,
    ).toBe(true);
  });

  it('blocks a person from approving their own work', () => {
    const decision = evaluateApproval({
      requester: 'maker',
      approver: 'maker',
      approverRole: 'maker',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('same_person');
  });

  it('treats names case-insensitively and defaults to "user"', () => {
    expect(
      evaluateApproval({ requester: 'Maker', approver: ' MAKER ' }).code,
    ).toBe('same_person');
    expect(
      evaluateApproval({ approver: 'user', approverRole: 'checker' }).code,
    ).toBe('same_person');
  });

  it('blocks makers approving another maker', () => {
    expect(evaluateApproval({ requester: 'alice', approver: 'bob' }).code).toBe(
      'role_not_allowed',
    );
  });

  it('allows an audited self-approval with a reason', () => {
    const decision = evaluateApproval({
      requester: 'maker',
      approver: 'maker',
      approverRole: 'maker',
      override: true,
      reason: 'Solo demo run',
    });
    expect(decision).toEqual({ allowed: true, overrideApplied: true });
  });

  it('requires a reason when overriding', () => {
    const decision = evaluateApproval({
      requester: 'maker',
      approver: 'maker',
      override: true,
      reason: '  ',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('reason_required');
  });

  it('normalises roles to the three supported human roles', () => {
    expect(normalizeRole('reviewer')).toBe('checker');
    expect(normalizeRole('ADMIN')).toBe('admin');
    expect(normalizeRole(null)).toBe('maker');
  });
});

describe('single-human approval (default)', () => {
  it('lets the requester approve their own work, whatever their role', () => {
    expect(
      evaluateApproval({
        requester: 'ada',
        approver: 'ada',
        approverRole: 'maker',
        requireFourEyes: false,
      }),
    ).toEqual({ allowed: true, overrideApplied: false });
  });

  it('still needs a named, signed-in approver', () => {
    expect(
      evaluateApproval({
        requester: 'ada',
        approver: '',
        requireFourEyes: false,
      }).allowed,
    ).toBe(false);
  });
});
