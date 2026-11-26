import { describe, expect, test } from 'bun:test';
import { buildFunctionUpdatePrompt } from './function-update.prompt';

describe('structured function update prompt', () => {
  test('carries the function, behaviour and criteria into the pipeline', () => {
    const prompt = buildFunctionUpdatePrompt({
      moduleName: 'Payments',
      symbol: 'calculateFee(amount)',
      file: 'src/fees.ts',
      currentBehavior: 'Rounds down',
      desiredBehavior: 'Round to the nearest cent',
      criteria: ['Adds a unit test', ' Existing tests still pass '],
    });

    expect(prompt).toContain('Payments');
    expect(prompt).toContain('calculateFee(amount)');
    expect(prompt).toContain('src/fees.ts');
    expect(prompt).toContain('Round to the nearest cent');
    expect(prompt).toContain('- Adds a unit test');
    expect(prompt).toContain('- Existing tests still pass');
    expect(prompt).toContain('Do not write to the default branch');
  });

  test('omits optional sections and blank criteria', () => {
    const prompt = buildFunctionUpdatePrompt({
      moduleName: 'Auth',
      symbol: 'verifyToken',
      desiredBehavior: 'Reject expired tokens',
      criteria: [' ', ''],
    });

    expect(prompt).not.toContain('Current behaviour');
    expect(prompt).not.toContain('Acceptance criteria');
    expect(prompt).toContain('Reject expired tokens');
  });
});
