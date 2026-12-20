// Check 10 of the connector contract suite (.agents/connector-contract.md section 10.1):
// `configure` accepts the options, and refuses wrong ones with the right key in `issues`.

import type { Connector } from '../../contract/connector';
import type { Options } from '../../model/options';
import type { Issue } from '../../runtime/enforce';

/** Options that `configure` must refuse, and the key its issues must name. */
interface WrongOptions {
  readonly options: Options;
  readonly key: string;
  readonly accepted: string;
}

const NOT_NAMED =
  'configure refuses the options, but its issues do not name this key.';

/** The first of `base`, `base1`, `base2` and so on that is not taken. */
function freeName(base: string, taken: readonly string[]): string {
  let name = base;
  for (let n = 1; taken.includes(name); n += 1) {
    name = `${base}${String(n)}`;
  }
  return name;
}

function withoutKey(options: Options, key: string): Options {
  return Object.fromEntries(
    Object.entries(options).filter(([one]) => one !== key),
  );
}

function missingKeys(
  connector: Connector,
  options: Options,
): readonly WrongOptions[] {
  return connector.configFields
    .filter(({ required }) => required)
    .map(({ key }) => ({
      options: withoutKey(options, key),
      key,
      accepted: 'configure accepts the options without this required key.',
    }));
}

function badChoices(
  connector: Connector,
  options: Options,
): readonly WrongOptions[] {
  return connector.configFields.flatMap(({ key, choices }) => {
    if (choices === undefined) {
      return [];
    }
    const value = freeName(
      'notAChoice',
      choices.map(one => one.value),
    );
    return [
      {
        options: { ...options, [key]: value },
        key,
        accepted: 'configure accepts a value that is not one of the choices.',
      },
    ];
  });
}

function unknownKey(connector: Connector, options: Options): WrongOptions {
  const key = freeName(
    'unknownOption',
    connector.configFields.map(one => one.key),
  );
  return {
    options: { ...options, [key]: 'x' },
    key,
    accepted: 'configure accepts a key that is not a config field.',
  };
}

function wrongOptions(
  connector: Connector,
  options: Options,
): readonly WrongOptions[] {
  return [
    ...missingKeys(connector, options),
    ...badChoices(connector, options),
    unknownKey(connector, options),
  ];
}

function checkRefused(
  connector: Connector,
  wrong: WrongOptions,
): readonly Issue[] {
  const answer = connector.configure(wrong.options);
  const path = `options.${wrong.key}`;
  if (answer.ok) {
    return [{ path, message: wrong.accepted }];
  }
  const named = (answer.error.issues ?? []).some(one => one.path === wrong.key);
  return named ? [] : [{ path, message: NOT_NAMED }];
}

/** Finds each fault in how `configure` treats right and wrong options. It sends nothing. */
export function checkConfigure(
  connector: Connector,
  options: Options,
): readonly Issue[] {
  if (!connector.configure(options).ok) {
    return [
      {
        path: 'options',
        message: 'configure refuses the options given to the suite.',
      },
    ];
  }
  return wrongOptions(connector, options).flatMap(wrong =>
    checkRefused(connector, wrong),
  );
}
