import { describe, expect, it } from 'vitest';
import { connectorOf } from '../../../src/testkit/contract/exports';
import { fakeConnector } from '../runtime/fake-connector';

const books = fakeConnector({});
const other = fakeConnector({});
const exports = { books };

describe('the exports of a connector package (check 11)', () => {
  it('finds the one connector of an import', () => {
    const module = { __esModule: true, 'module.exports': exports, books };
    expect(connectorOf(module)).toEqual({ connector: books, issues: [] });
  });

  it('finds the one connector of a require', () => {
    const module = { __esModule: true, default: exports, books };
    expect(connectorOf(module)).toEqual({ connector: books, issues: [] });
  });

  it('names each export besides the connector', () => {
    const { issues } = connectorOf({ books, helper: () => 1, other });
    expect(issues).toEqual([
      {
        path: 'module.helper',
        message: 'The package exports more than its connector.',
      },
      {
        path: 'module.other',
        message: 'The package exports more than its connector.',
      },
    ]);
  });

  it('names a default export that is not the exports of the package', () => {
    const { connector, issues } = connectorOf({ books, default: other });
    expect([connector, issues.map(({ path }) => path)]).toEqual([
      books,
      ['module.default'],
    ]);
  });

  it('says when the package exports no connector', () => {
    expect(connectorOf({ helper: 1 })).toEqual({
      issues: [
        {
          path: 'module.helper',
          message: 'The package exports more than its connector.',
        },
        { path: 'module', message: 'The package exports no connector.' },
      ],
    });
  });

  it('takes a value without a manifest for something other than a connector', () => {
    const { connector } = connectorOf({ books: { ...books, manifest: {} } });
    expect(connector).toBeUndefined();
  });
});
