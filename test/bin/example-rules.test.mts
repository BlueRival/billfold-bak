// The rules that run the examples of the website's overview page, on made-up Markdown.

import { describe, expect, it } from 'vitest';
import { exampleFault, examplePrograms } from '../../bin/example-rules.mts';

const FENCE = '```';

const MARKDOWN = [
  '## Example',
  '',
  'Some text.',
  '',
  `${FENCE}javascript Example of billfold`,
  "console.log('one');",
  '// one',
  FENCE,
  '',
  `${FENCE}shell`,
  'npm install billfold',
  FENCE,
  '',
  `${FENCE}javascript`,
  "console.log('two');",
  "console.log('three');",
  '// two',
  '// three',
  FENCE,
  '',
].join('\n');

const [first, second] = examplePrograms('example.md', MARKDOWN);

describe('examplePrograms', () => {
  it('takes every javascript block, in order, and leaves other languages out', () => {
    expect(
      examplePrograms('example.md', MARKDOWN).map(one => one.name),
    ).toEqual(['example.md, program 1', 'example.md, program 2']);
  });

  it('keeps the code of a block and nothing of its fence', () => {
    expect(first?.code).toBe("console.log('one');\n// one\n");
  });

  it('reads what a program prints from its lines that start with "// "', () => {
    expect(second?.prints).toBe('two\nthree\n');
  });

  it('finds no program in a file without a javascript block', () => {
    expect(
      examplePrograms('none.md', `## None\n\n${FENCE}shell\nls\n${FENCE}\n`),
    ).toEqual([]);
  });
});

describe('exampleFault', () => {
  const program = { name: 'example.md, program 1', code: '', prints: 'one\n' };

  it('finds nothing when the program printed what it says and nothing on stderr', () => {
    expect(
      exampleFault(program, { failure: '', stdout: 'one\n', stderr: '' }),
    ).toBe('');
  });

  it('names the program and what it printed when the output differs', () => {
    expect(
      exampleFault(program, { failure: '', stdout: 'two\n', stderr: '' }),
    ).toBe(
      'example.md, program 1: printed "two\\n" and wrote "" to stderr. It says it prints "one\\n".',
    );
  });

  it('counts anything written to stderr as a fault', () => {
    expect(
      exampleFault(program, {
        failure: '',
        stdout: 'one\n',
        stderr: 'warning\n',
      }),
    ).not.toBe('');
  });

  it('reports a program that failed or did not exit in time', () => {
    expect(
      exampleFault(program, { failure: 'exit code 1', stdout: '', stderr: '' }),
    ).toBe(
      'example.md, program 1: failed, or did not exit in time: exit code 1',
    );
  });
});
