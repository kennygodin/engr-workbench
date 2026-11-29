import { isAbsolute, relative, resolve } from 'node:path';

/** True when `target` is `base` itself or somewhere under it. Guards every recursive delete. */
export function isInside(base: string, target: string) {
  const path = relative(resolve(base), resolve(target));
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}
