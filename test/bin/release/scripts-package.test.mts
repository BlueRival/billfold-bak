import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { z } from 'zod';
import { parseWith } from '../../../bin/release/parse.mts';

const zodOf = z.looseObject({ zod: z.string() });

function read(file: string): string {
  return readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
}

describe('bin/release/package.json', () => {
  it('pins the zod that the library and the tests of the release scripts run on', () => {
    const scripts = parseWith(
      z.looseObject({ dependencies: zodOf }),
      JSON.parse(read('bin/release/package.json')),
      'bin/release/package.json is not valid',
    );
    const library = parseWith(
      z.looseObject({ dependencies: zodOf }),
      JSON.parse(read('package.json')),
      'package.json is not valid',
    );

    assert.equal(scripts.dependencies.zod, library.dependencies.zod);
  });
});
