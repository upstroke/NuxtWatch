/**
 * Lets plain Node load the project's TypeScript modules: maps the `@lib/` and `@server/` aliases
 * and adds `.ts` to extensionless local imports, so Node's type stripping can run them. Importing
 * this file registers the hook; modules that rely on it must be imported afterwards.
 */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const aliases = { '@lib/': 'src/lib/', '@server/': 'server/' };

/** Resolves aliases and extensionless local imports; package imports are unchanged. */
function resolveProjectModule(specifier, context, nextResolve) {
  let target = specifier;
  for (const [alias, directory] of Object.entries(aliases)) {
    if (target.startsWith(alias)) {
      target = pathToFileURL(path.join(projectRoot, directory, target.slice(alias.length))).href;
    }
  }
  const isLocal = target.startsWith('file:') || target.startsWith('.');
  if (isLocal && !path.extname(target) && context.parentURL?.startsWith('file:')) {
    const base = target.startsWith('file:')
      ? fileURLToPath(target)
      : path.resolve(path.dirname(fileURLToPath(context.parentURL)), target);
    if (existsSync(`${base}.ts`)) target = pathToFileURL(`${base}.ts`).href;
  }
  return nextResolve(target, context);
}

registerHooks({ resolve: resolveProjectModule });

/** Imports a project module by its root-relative path; the hook is registered at this point. */
export function importProjectModule(relativePath) {
  return import(pathToFileURL(path.join(projectRoot, relativePath)).href);
}
