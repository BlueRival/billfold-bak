// Prints which package a release tag releases, and its version, as lines the release
// workflow appends to GITHUB_OUTPUT. TAG is the tag, as GitHub gives it.
//
//   directory=connectors/qb
//   prefix=qb-
//   version=0.4.1

import { z } from 'zod';
import { packageOfTag } from './packages.mts';
import { parseWith } from './parse.mts';

const MAX_TAG_LENGTH = 200;

const environmentSchema = z.object({
  TAG: z.string().min(1).max(MAX_TAG_LENGTH),
});

try {
  const input = parseWith(
    environmentSchema,
    // Only this variable, read by name: the rest of the environment may hold secrets.
    { TAG: process.env['TAG'] },
    'TAG is not valid',
  );
  const release = packageOfTag(input.TAG);
  console.log(`directory=${release.package.directory}`);
  console.log(`prefix=${release.package.tagPrefix}`);
  console.log(`version=${release.version}`);
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
