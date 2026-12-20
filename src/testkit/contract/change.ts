// How check 6 changes one value of a fixture's input (.agents/connector-contract.md section 10.1).

import type { JsonValue } from '../../contract/http';

const RUNS = [
  '0123456789',
  'abcdefghijklmnopqrstuvwxyz',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
];

/** A text with its last letter or digit one step up or down, when there is such a step. */
function stepOf(text: string, by: 1 | -1): readonly string[] {
  const at = text.search(/[0-9A-Za-z][^0-9A-Za-z]*$/);
  const last = text.charAt(at);
  return RUNS.filter(run => last !== '' && run.includes(last))
    .map(run => run.charAt(run.indexOf(last) + by))
    .filter(next => next !== '')
    .map(next => `${text.slice(0, at)}${next}${text.slice(at + 1)}`);
}

/**
 * The values to try in place of one value, in order. A boolean becomes the other one and a number
 * goes up by one. A text becomes another of the values its field can have, else its last letter
 * or digit moves one step up, then one step down.
 */
export function changesOf(
  value: JsonValue,
  options: readonly string[] | undefined,
): readonly JsonValue[] {
  if (typeof value === 'boolean') {
    return [!value];
  }
  if (typeof value === 'number') {
    return [value + 1];
  }
  if (typeof value !== 'string') {
    return [];
  }
  const others = (options ?? []).filter(option => option !== value);
  return others.length > 0
    ? others
    : [...stepOf(value, 1), ...stepOf(value, -1)];
}
