// Builds the packages that are published: core first, then each connector, because a
// connector's types point at core's dist. Each build removes its dist first. A file left
// in dist from an earlier build would otherwise be published with the new ones.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

// Removes dist inside one package folder, and only there.
const clean = (packageDir: string): void => {
  const dist = join(packageDir, 'dist');
  if (!existsSync(dist)) {
    return;
  }
  const resolved = realpathSync(dist);
  if (
    !resolved.startsWith(root + sep) ||
    resolved !== join(realpathSync(packageDir), 'dist')
  ) {
    throw new Error(
      `Refusing to remove ${resolved}: it is not the dist folder of a package.`,
    );
  }
  rmSync(resolved, { recursive: true, force: true });
};

const build = (packageDir: string): boolean => {
  clean(packageDir);
  const built = spawnSync(
    process.execPath,
    [tsc, '-p', 'tsconfig.build.json'],
    {
      cwd: packageDir,
      stdio: 'inherit',
    },
  );
  return built.status === 0;
};

const connectorsDir = join(root, 'connectors');
const connectors = existsSync(connectorsDir)
  ? readdirSync(connectorsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => join(connectorsDir, entry.name))
      .filter(dir => existsSync(join(dir, 'tsconfig.build.json')))
  : [];

const ok = [root, ...connectors].every(build);
process.exitCode = ok ? 0 : 1;
