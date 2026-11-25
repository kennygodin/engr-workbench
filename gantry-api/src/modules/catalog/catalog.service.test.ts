import { describe, expect, it } from 'bun:test';
import { slugify } from '../../common/utils/slug';
import { uniqueSlug } from './catalog.slug';

describe('catalog slugs', () => {
  it('slugifies a human-readable feature name', () => {
    expect(slugify('Send OTP / Email')).toBe('send-otp-email');
  });

  it('keeps slugs unique within a module', () => {
    const seen = new Set<string>();
    expect(uniqueSlug(seen, 'Send OTP')).toBe('send-otp');
    expect(uniqueSlug(seen, 'Send OTP')).toBe('send-otp-x');
    expect(uniqueSlug(seen, 'Send OTP')).toBe('send-otp-x-x');
  });
});
