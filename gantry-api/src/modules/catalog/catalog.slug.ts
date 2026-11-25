import { slugify } from '../../common/utils/slug';

/** First slug for a name that isn't taken, adding "-x" on collision. */
export function uniqueSlug(seen: Set<string>, name: string) {
  let slug = slugify(name) || 'test-case';
  while (seen.has(slug)) slug = `${slug}-x`;
  seen.add(slug);
  return slug;
}
