// The fixtures of the connector contract suite (.agents/connector-contract.md section 10.1):
// `<adapter id>/<object>/<case>.json` and `auth/<step>.json`. A sign-in fixture holds one recorded
// answer; an operation fixture holds one for each request the operation sends.

import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { JsonValue } from '../../contract/http';
import { createError, ErrorCode } from '../../model/errors';
import { err } from '../../model/result';
import type { Result } from '../../model/result';
import { validate } from '../../runtime/validate';
import { ObjectType, Operation } from '../../model/operations';
import type { Issue } from '../../runtime/enforce';

/** Any JSON value, read only. */
const Json: z.ZodType<JsonValue> = z.json();

/** Whether the answer is a success, so the fixture needs no `expected`. */
export const isSuccess = (status: number): boolean =>
  status >= 200 && status < 300;

export const Response = z
  .strictObject({
    status: z.int().min(100).max(599),
    headers: z.record(z.string(), z.string()).readonly(),
    body: Json,
  })
  .readonly();

const Recorded = {
  /** The vendor doc URL, or 'sandbox YYYY-MM-DD'. */
  source: z.string().min(1),
  request: Json.optional(),
  response: Response,
  expected: z
    .strictObject({
      code: ErrorCode,
      retryable: z.boolean(),
      /** The delay that the error carries. Check 9 runs every fixture that has one. */
      retryAfterMs: z.int().nonnegative().optional(),
    })
    .readonly()
    .optional(),
};

const NEEDS_EXPECTED = {
  message: 'An error answer needs its expected code and retryability.',
  path: ['expected'],
};

interface Outcome {
  readonly response: { readonly status: number };
  readonly expected?: { readonly code: ErrorCode } | undefined;
}

const hasExpected = ({ response, expected }: Outcome): boolean =>
  isSuccess(response.status) || expected !== undefined;

const EARLY_FAILURE = {
  message: 'Every answer before the last one is a success.',
  path: ['before'],
};

interface Turns {
  readonly before?: readonly { readonly status: number }[] | undefined;
}

const succeedsEarly = ({ before }: Turns): boolean =>
  (before ?? []).every(({ status }) => isSuccess(status));

const Answer = z.strictObject(Recorded);

/** An answer of the vendor's sign-in service. */
export const AuthFixture = Answer.refine(
  hasExpected,
  NEEDS_EXPECTED,
).readonly();
export type AuthFixture = z.infer<typeof AuthFixture>;

/** An answer of the vendor's API to one operation of an adapter. */
export const Fixture = z
  .strictObject({
    ...Recorded,
    /** The answers to the requests the operation sends before its last one, in order. `response` answers the last. */
    before: z.array(Response).readonly().optional(),
    operation: Operation,
    input: Json.optional(),
    /** The id that get, update, void and delete are called with. */
    id: z.string().min(1).optional(),
    /** For a list: its page holds every record, because the vendor answers every record in one page. */
    complete: z.literal(true).optional(),
    /** For a list: the next cursor comes from the request, not from the answer, so the same answer twice cannot repeat it. */
    cursorFromRequest: z.literal(true).optional(),
  })
  .refine(hasExpected, NEEDS_EXPECTED)
  .refine(succeedsEarly, EARLY_FAILURE)
  .readonly();
export type Fixture = z.infer<typeof Fixture>;

/** What a fixture folder may name: an object or the company. */
const FixtureObject = z.enum([...ObjectType.options, 'company']);
export type FixtureObject = z.infer<typeof FixtureObject>;

const AuthStep = z.enum(['exchange', 'refresh', 'revoke']);
type AuthStep = z.infer<typeof AuthStep>;

export interface Case {
  readonly adapterId: string;
  readonly object: FixtureObject;
  /** The name of the file, without `.json`. */
  readonly name: string;
  readonly fixture: Fixture;
}

export interface Fixtures {
  readonly cases: readonly Case[];
  readonly auth: Readonly<Partial<Record<AuthStep, AuthFixture>>>;
  readonly issues: readonly Issue[];
}

export interface FixtureFile {
  /** Below the fixtures folder, with `/` between the parts. */
  readonly path: string;
  readonly text: string;
}

type Read =
  | { readonly case: Case }
  | { readonly step: AuthStep; readonly fixture: AuthFixture }
  | { readonly issue: Issue };

type Parsed<T> = { readonly issue: Issue } | { readonly value: T };

/** The JSON value of a text, or `validation_failed` when the text is not JSON. */
export const parseJson = (text: string): Result<z.core.util.JSONType> => {
  try {
    return validate(z.json(), JSON.parse(text));
  } catch {
    return err(createError('validation_failed'));
  }
};

function readParsed<T>(schema: z.ZodType<T>, file: FixtureFile): Parsed<T> {
  const path = `fixtures/${file.path}`;
  const json = parseJson(file.text);
  if (!json.ok) {
    return { issue: { path, message: 'The file is not JSON.' } };
  }
  const read = schema.safeParse(json.value);
  return read.success
    ? { value: read.data }
    : {
        issue: {
          path,
          message: read.error.issues
            .map(issue => `${issue.path.join('.')}: ${issue.message}`)
            .join(' '),
        },
      };
}

const WHERE =
  'A fixture is <adapter id>/<object>/<case>.json or auth/<exchange, refresh or revoke>.json.';

function readAuth(file: FixtureFile, name: string): Read {
  const step = AuthStep.safeParse(name);
  const read = readParsed(AuthFixture, file);
  if (!step.success) {
    return { issue: { path: `fixtures/${file.path}`, message: WHERE } };
  }
  return 'issue' in read ? read : { step: step.data, fixture: read.value };
}

/** The one operation of the company and of the ledger lines. */
const ONLY: Readonly<Partial<Record<FixtureObject, Operation>>> = {
  company: 'get',
  ledger_line: 'list',
};

function checkOperation(read: Read): Read {
  if (!('case' in read)) {
    return read;
  }
  const { object, fixture } = read.case;
  const only = ONLY[object];
  return only === undefined || only === fixture.operation
    ? read
    : {
        issue: {
          path: `fixtures/${read.case.adapterId}/${object}/${read.case.name}.json`,
          message: `The operation of ${object} is ${only}.`,
        },
      };
}

function readCase(file: FixtureFile, parts: readonly string[]): Read {
  const [adapterId = '', folder, name = ''] = parts;
  const object = FixtureObject.safeParse(folder);
  if (!object.success || parts.length !== 3) {
    return { issue: { path: `fixtures/${file.path}`, message: WHERE } };
  }
  const read = readParsed(Fixture, file);
  return 'issue' in read
    ? read
    : { case: { adapterId, object: object.data, name, fixture: read.value } };
}

function readOne(file: FixtureFile): Read {
  const parts = file.path.replace(/\.json$/, '').split('/');
  const [first, second] = parts;
  return first === 'auth' && second !== undefined && parts.length === 2
    ? readAuth(file, second)
    : checkOperation(readCase(file, parts));
}

/** Reads the fixtures of a connector from the text of its files. */
export function readFixtures(files: readonly FixtureFile[]): Fixtures {
  const reads = files.filter(({ path }) => path.endsWith('.json')).map(readOne);
  return {
    cases: reads.flatMap(read => ('case' in read ? [read.case] : [])),
    auth: Object.fromEntries(
      reads.flatMap(read =>
        'step' in read ? [[read.step, read.fixture]] : [],
      ),
    ),
    issues: reads.flatMap(read => ('issue' in read ? [read.issue] : [])),
  };
}

/** Reads every fixture file below a folder. */
export async function loadFixtures(
  folder: Readonly<URL> | string,
): Promise<Fixtures> {
  const root = typeof folder === 'string' ? folder : fileURLToPath(folder);
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
    .map(entry => relative(root, join(entry.parentPath, entry.name)))
    .toSorted((a, b) => a.localeCompare(b));
  const files = await Promise.all(
    paths.map(async path => ({
      path: path.split(sep).join('/'),
      text: await readFile(join(root, path), 'utf8'),
    })),
  );
  return readFixtures(files);
}
