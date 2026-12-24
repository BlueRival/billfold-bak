// Writes a new version into package.json and package-lock.json. Only the version changes:
// every other field keeps its place, and the text keeps the format npm writes, two spaces
// and a newline at the end. This is done here, not by `npm version`, because npm runs an
// install for a workspace, which needs the network.

import { z } from 'zod';
import { parseWith } from './parse.mts';
import { CORE, POINTER, type Package } from './packages.mts';

const LOCK = 'package-lock.json';

// Records keep the order of the fields as the file has them; an object schema would not.
const fieldsSchema = z.record(z.string(), z.json());
const manifestSchema = fieldsSchema.and(z.object({ version: z.string() }));
const lockSchema = fieldsSchema.and(
  z.object({ packages: z.record(z.string(), fieldsSchema) }),
);

function text(value: Readonly<object>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The text of a package.json with the version changed. */
export function manifestWithVersion(manifest: string, version: string): string {
  const fields = parseWith(
    manifestSchema,
    JSON.parse(manifest),
    'package.json is not valid',
  );
  return text({ ...fields, version });
}

// The entry of a package in the lock: "" for the root, its folder for a workspace.
function lockKey(pkg: Package): string {
  return pkg.directory === CORE.directory ? '' : pkg.directory;
}

/** The text of a package-lock.json with the version of one package changed. It does not hold billfold. */
export function lockWithVersion(
  lock: string,
  pkg: Package,
  version: string,
): string {
  // It is no workspace, so the lock does not hold it: npm would fetch the core it depends on
  // from the registry, beside the core of this repository.
  if (pkg.directory === POINTER.directory) {
    return lock;
  }
  const fields = parseWith(
    lockSchema,
    JSON.parse(lock),
    `${LOCK} is not valid`,
  );
  const key = lockKey(pkg);
  const entry = fields.packages[key];
  if (entry === undefined) {
    throw new Error(
      `${LOCK} has no entry for ${pkg.directory}. Run npm install, and commit the lock.`,
    );
  }
  const packages = { ...fields.packages, [key]: { ...entry, version } };
  const top = key === '' ? { version } : {};
  return text({ ...fields, ...top, packages });
}
