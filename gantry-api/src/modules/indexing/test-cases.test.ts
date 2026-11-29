import { describe, expect, it } from 'bun:test';
import { extractTestCases } from './test-cases';

describe('extractTestCases', () => {
  it('reads describe and it blocks and keeps the group chain', () => {
    const source = `
import { x } from './x';
describe('Auth service', () => {
  it('signs a user in', () => {});
  describe('when the token expired', () => {
    test("refreshes it", () => {});
  });
  it.skip('is skipped but still a case', () => {});
});
test('top level', () => {});
`;
    const cases = extractTestCases('src/auth.spec.ts', source);
    expect(cases).toEqual([
      {
        name: 'signs a user in',
        description: 'src/auth.spec.ts › Auth service',
      },
      {
        name: 'refreshes it',
        description: 'src/auth.spec.ts › Auth service › when the token expired',
      },
      {
        name: 'is skipped but still a case',
        description: 'src/auth.spec.ts › Auth service',
      },
      { name: 'top level', description: 'src/auth.spec.ts' },
    ]);
  });

  it('reads Python test functions with their class', () => {
    const source = `
class TestWallet:
    def test_debits_the_balance(self):
        pass

def test_standalone():
    pass
`;
    expect(extractTestCases('tests/test_wallet.py', source)).toEqual([
      {
        name: 'debits the balance',
        description: 'tests/test_wallet.py › TestWallet',
      },
      { name: 'standalone', description: 'tests/test_wallet.py' },
    ]);
  });

  it('reads Go tests and attributed tests, and ignores other files', () => {
    expect(
      extractTestCases('a_test.go', 'func TestParseAmount(t *testing.T) {}'),
    ).toEqual([{ name: 'Parse Amount', description: 'a_test.go' }]);
    expect(
      extractTestCases('A.java', '  @Test\n  void rejectsNegativeAmounts() {}'),
    ).toEqual([{ name: 'rejects Negative Amounts', description: 'A.java' }]);
    expect(extractTestCases('README.md', 'describe("x", () => {})')).toEqual(
      [],
    );
  });
});
