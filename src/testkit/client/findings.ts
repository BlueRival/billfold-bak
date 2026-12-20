import type { BillfoldError, ErrorCode } from '../../model/errors';
import type { Result } from '../../model/result';
import type { Issue } from '../../runtime/enforce';

/** The name of the field at a path: `lines.0.amount` is in the field `lines.amount`. */
const fieldAt = (path: string): string => path.replace(/\.[0-9]+(?=\.|$)/g, '');

const namesOf = (paths: readonly string[]): string =>
  [...new Set(paths.map(fieldAt))]
    .toSorted((a, b) => a.localeCompare(b))
    .join(', ');

const describe = (code: string, fields: string): string =>
  fields === '' ? code : `${code} for ${fields}`;

/** The error that a call must give. */
export interface Wanted {
  readonly codes: readonly ErrorCode[];
  /** Exactly the fields that it must name. Nothing when that is open. */
  readonly fields?: readonly string[];
}

/** The faults that a run of the client suite has found. */
export class Findings {
  #issues: readonly Issue[] = [];

  get issues(): readonly Issue[] {
    return this.#issues;
  }

  add(path: string, message: string): void {
    this.#issues = [...this.#issues, { path, message }];
  }

  addAll(path: string, issues: readonly Issue[]): void {
    for (const issue of issues) {
      this.add(`${path}.${issue.path}`, issue.message);
    }
  }

  /** Gives the value of a call that must work. */
  expectOk<T>(path: string, answer: Result<T>): T | undefined {
    if (answer.ok) {
      return answer.value;
    }
    const { code, issues = [] } = answer.error;
    const given = describe(code, namesOf(issues.map(issue => issue.path)));
    this.add(path, `It must work, and it gives ${given}.`);
    return undefined;
  }

  /** Checks a call that must fail. */
  expectError<T>(path: string, answer: Result<T>, wanted: Wanted): void {
    const given = answer.ok ? undefined : this.#compare(answer.error, wanted);
    const fields = namesOf(wanted.fields ?? []);
    const must = `It must give ${describe(wanted.codes.join(' or '), fields)}`;
    if (answer.ok) {
      this.add(path, `${must}, and it works.`);
    } else if (given !== undefined) {
      this.add(path, `${must}, and it gives ${given}.`);
    }
  }

  #compare(
    { code, issues = [] }: BillfoldError,
    { codes, fields }: Wanted,
  ): string | undefined {
    const given = namesOf(issues.map(({ path }) => path));
    const isRight =
      codes.includes(code) &&
      (fields === undefined || given === namesOf(fields));
    return isRight ? undefined : describe(code, given);
  }
}
