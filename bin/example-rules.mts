// The rules that run the examples of the website's overview page (site/pages/overview/examples).
// Each javascript code block in them is a program. Its lines that start with "// " are what it
// prints, in that order, and it prints nothing else. So the page never shows code that fails, or
// output that the code does not print. bin/pack-test.mts runs the programs.

// A javascript code block: the line that opens it, its code, and the line that closes it.
const BLOCK = /^```javascript[^\n]*\n(?<code>.*?)^```[ \t]*$/gmsu;

// A line of a program that starts with this shows what the program prints.
const PRINTS = '// ';

export interface Program {
  /** The file of the example, and which of its programs this is. */
  readonly name: string;
  readonly code: string;
  /** What the program says it prints. */
  readonly prints: string;
}

/** How a run of a program ended. `failure` is '' when it exited by itself with code 0. */
export interface Outcome {
  readonly failure: string;
  readonly stdout: string;
  readonly stderr: string;
}

function printsOf(code: string): string {
  return code
    .split('\n')
    .filter(line => line.startsWith(PRINTS))
    .map(line => `${line.slice(PRINTS.length)}\n`)
    .join('');
}

/** The programs of one example file, in the order they appear in it. */
export function examplePrograms(
  file: string,
  markdown: string,
): readonly Program[] {
  return [...markdown.matchAll(BLOCK)].map((block, at) => {
    const code = block.groups?.['code'] ?? '';
    return {
      name: `${file}, program ${String(at + 1)}`,
      code,
      prints: printsOf(code),
    };
  });
}

/** What is wrong with a run of a program, or '' when it printed what it says it prints. */
export function exampleFault(program: Program, outcome: Outcome): string {
  if (outcome.failure !== '') {
    return `${program.name}: failed, or did not exit in time: ${outcome.failure}`;
  }
  if (outcome.stdout === program.prints && outcome.stderr === '') {
    return '';
  }
  return (
    `${program.name}: printed ${JSON.stringify(outcome.stdout)} and wrote ` +
    `${JSON.stringify(outcome.stderr)} to stderr. It says it prints ${JSON.stringify(program.prints)}.`
  );
}
