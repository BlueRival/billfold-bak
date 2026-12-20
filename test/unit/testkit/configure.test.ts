import { describe, expect, it } from 'vitest';
import type { Connector } from '../../../src/contract/connector';
import { createError } from '../../../src/model/errors';
import type { ConfigField, Options } from '../../../src/model/options';
import { err } from '../../../src/model/result';
import { checkConfigure } from '../../../src/testkit/contract/configure';
import { fakeConnector } from '../runtime/fake-connector';

const FIELDS: readonly ConfigField[] = [
  { key: 'key', label: 'Key', kind: 'secret', required: true },
  {
    key: 'region',
    label: 'Region',
    kind: 'choice',
    required: true,
    choices: [
      { value: 'us', label: 'US' },
      { value: 'eu', label: 'EU' },
    ],
  },
  { key: 'note', label: 'Note', kind: 'text', required: false },
];

const OPTIONS: Options = { key: 'k-1', region: 'us' };

type Rule = 'missing' | 'choice' | 'unknown';

/** Finds the faults in the options, leaving out the rules a test switches off. */
function faultsOf(options: Options, skip: readonly Rule[]): readonly string[] {
  const known = new Map(FIELDS.map(field => [field.key, field]));
  const missing = FIELDS.filter(
    f => f.required && options[f.key] === undefined,
  );
  const unknown = Object.keys(options).filter(key => !known.has(key));
  const choices = Object.entries(options).filter(([key, value]) => {
    const offered = known.get(key)?.choices;
    return offered !== undefined && !offered.some(one => one.value === value);
  });
  return [
    ...(skip.includes('missing') ? [] : missing.map(({ key }) => key)),
    ...(skip.includes('unknown') ? [] : unknown),
    ...(skip.includes('choice') ? [] : choices.map(([key]) => key)),
  ];
}

/** A connector whose `configure` checks the options, except for the rules in `skip`. */
function connectorThat(skip: readonly Rule[] = [], rename = false): Connector {
  const base = fakeConnector({});
  return {
    ...base,
    configFields: FIELDS,
    configure: options => {
      const paths = faultsOf(options, skip);
      const issues = paths.map(path => ({
        path: rename ? 'options' : path,
        message: 'Wrong.',
      }));
      return issues.length > 0
        ? err(createError('config_invalid', { issues }))
        : base.configure(options);
    },
  };
}

describe('checkConfigure', () => {
  it('finds nothing wrong when configure checks every option', () => {
    expect(checkConfigure(connectorThat(), OPTIONS)).toEqual([]);
  });

  it('finds that configure refuses the options it was given', () => {
    expect(checkConfigure(connectorThat(), { key: 'k-1' })).toEqual([
      {
        path: 'options',
        message: 'configure refuses the options given to the suite.',
      },
    ]);
  });

  it('finds each required key that configure lets be left out', () => {
    expect(checkConfigure(connectorThat(['missing']), OPTIONS)).toEqual([
      {
        path: 'options.key',
        message: 'configure accepts the options without this required key.',
      },
      {
        path: 'options.region',
        message: 'configure accepts the options without this required key.',
      },
    ]);
  });

  it('finds a choice that configure accepts outside the list', () => {
    expect(checkConfigure(connectorThat(['choice']), OPTIONS)).toEqual([
      {
        path: 'options.region',
        message: 'configure accepts a value that is not one of the choices.',
      },
    ]);
  });

  it('finds an unknown key that configure accepts', () => {
    const faults = checkConfigure(connectorThat(['unknown']), OPTIONS);
    expect(faults).toEqual([
      {
        path: 'options.unknownOption',
        message: 'configure accepts a key that is not a config field.',
      },
    ]);
  });

  it('finds each refusal that does not name the key in its issues', () => {
    const paths = checkConfigure(connectorThat([], true), OPTIONS).map(
      f => f.path,
    );
    expect(paths).toEqual([
      'options.key',
      'options.region',
      'options.region',
      'options.unknownOption',
    ]);
  });

  it('finds a refusal that has no issues at all', () => {
    const bare: Connector = {
      ...connectorThat(),
      configure: options =>
        options['unknownOption'] === undefined
          ? connectorThat().configure(options)
          : err(createError('config_invalid')),
    };
    expect(checkConfigure(bare, OPTIONS)).toEqual([
      {
        path: 'options.unknownOption',
        message:
          'configure refuses the options, but its issues do not name this key.',
      },
    ]);
  });

  it('picks an unknown key that no config field has', () => {
    const taken: Connector = {
      ...connectorThat(['unknown']),
      configFields: [
        ...FIELDS,
        { key: 'unknownOption', label: 'Taken', kind: 'text', required: false },
      ],
    };
    const paths = checkConfigure(taken, OPTIONS).map(f => f.path);
    expect(paths).toEqual(['options.unknownOption1']);
  });

  it('leaves the options it was given unchanged', () => {
    const options = { ...OPTIONS };
    checkConfigure(connectorThat(), options);
    expect(options).toEqual(OPTIONS);
  });
});
