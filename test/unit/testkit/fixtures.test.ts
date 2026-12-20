import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { FixtureFile } from '../../../src/testkit/contract/fixtures';
import {
  loadFixtures,
  readFixtures,
} from '../../../src/testkit/contract/fixtures';

const response = { status: 200, headers: {}, body: { Id: '1' } };
const read = { source: 'sandbox 2026-12-19', operation: 'get', response };
const refused = {
  source: 'https://books.test/docs/errors',
  operation: 'create',
  input: { name: 'Ada' },
  request: { Name: 'Ada' },
  response: { status: 400, headers: {}, body: { code: 'E1' } },
  expected: { code: 'rejected', retryable: false },
};
const refresh = { source: 'sandbox 2026-12-19', response };

const file = (path: string, value: object) => ({
  path,
  text: JSON.stringify(value),
});
const pathsOf = (texts: readonly FixtureFile[]) =>
  readFixtures(texts).issues.map(({ path }) => path);

describe('reading fixtures', () => {
  it('refuses an answer before the last one that is not a success', () => {
    const early = { ...read, before: [refused.response] };
    expect(readFixtures([file('v1/item/early.json', early)]).issues).toEqual([
      {
        path: 'fixtures/v1/item/early.json',
        message: 'before: Every answer before the last one is a success.',
      },
    ]);
  });

  it('reads a fixture of an adapter, with its object and case from its path', () => {
    const { cases, issues } = readFixtures([
      file('v1/invoice/refused.json', refused),
    ]);
    expect([cases, issues]).toEqual([
      [
        {
          adapterId: 'v1',
          object: 'invoice',
          name: 'refused',
          fixture: refused,
        },
      ],
      [],
    ]);
  });

  it('reads the company and the ledger lines as objects', () => {
    const { cases } = readFixtures([
      file('v1/company/one.json', read),
      file('v1/ledger_line/one.json', { ...read, operation: 'list' }),
    ]);
    expect(cases.map(({ object }) => object)).toEqual([
      'company',
      'ledger_line',
    ]);
  });

  it('reads the answers of the sign-in service apart from the adapters', () => {
    const { auth, cases } = readFixtures([file('auth/refresh.json', refresh)]);
    expect([auth, cases]).toEqual([{ refresh }, []]);
  });

  it('needs the expected code of an error', () => {
    const { expected: _, ...bare } = refused;
    expect(pathsOf([file('v1/invoice/refused.json', bare)])).toEqual([
      'fixtures/v1/invoice/refused.json',
    ]);
  });

  it('needs the source of every fixture', () => {
    const { source: _, ...bare } = read;
    expect(pathsOf([file('v1/invoice/one.json', bare)])).toEqual([
      'fixtures/v1/invoice/one.json',
    ]);
  });

  it('refuses an operation in a fixture of the sign-in service', () => {
    expect(pathsOf([file('auth/refresh.json', read)])).toEqual([
      'fixtures/auth/refresh.json',
    ]);
  });

  it('refuses a folder that names no object, and a step that is not one', () => {
    expect(
      pathsOf([
        file('v1/widget/one.json', read),
        file('auth/login.json', refresh),
        file('v1/one.json', read),
      ]),
    ).toEqual([
      'fixtures/v1/widget/one.json',
      'fixtures/auth/login.json',
      'fixtures/v1/one.json',
    ]);
  });

  it('refuses an operation that the company does not have', () => {
    const { issues } = readFixtures([
      file('v1/company/one.json', { ...read, operation: 'create' }),
    ]);
    expect(issues).toEqual([
      {
        path: 'fixtures/v1/company/one.json',
        message: 'The operation of company is get.',
      },
    ]);
  });

  it('refuses a file that is not JSON, and says why', () => {
    const { issues } = readFixtures([
      { path: 'v1/invoice/one.json', text: '{' },
    ]);
    expect(issues).toEqual([
      {
        path: 'fixtures/v1/invoice/one.json',
        message: 'The file is not JSON.',
      },
    ]);
  });

  it('leaves out files that are not JSON by name', () => {
    expect(readFixtures([{ path: 'README.md', text: '#' }])).toEqual({
      cases: [],
      auth: {},
      issues: [],
    });
  });
});

describe('loading fixtures from a folder', () => {
  it('takes the folder as a file URL', async () => {
    const folder = pathToFileURL(
      `${process.cwd()}/test/unit/testkit/fixtures/`,
    );
    const { cases } = await loadFixtures(folder);
    expect(cases.map(({ adapterId }) => adapterId)).toEqual(['v1']);
  });

  it('reads every file below the folder', async () => {
    const { cases, auth, issues } = await loadFixtures(
      'test/unit/testkit/fixtures',
    );
    expect([cases.map(({ name }) => name), Object.keys(auth), issues]).toEqual([
      ['one'],
      ['refresh'],
      [],
    ]);
  });
});
