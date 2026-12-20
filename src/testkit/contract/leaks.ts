// Check 7 of the connector contract suite (.agents/connector-contract.md section 10.1): the
// connector's id and name, adapter ids, vendor codes and the text of error fixtures appear nowhere
// in what the handle gives.

import type { JsonValue } from '../../contract/http';
import { capabilitiesOf } from '../../runtime/capabilities';
import type { Issue } from '../../runtime/enforce';
import { placesOf } from '../../runtime/places';
import { toFields } from '../client/record';
import { pathOf } from './answers';
import type { Subject } from './answers';
import { isSuccess } from './fixtures';
import type { Case } from './fixtures';
import { send } from './request';

const isWordCharacter = (character: string | undefined): boolean =>
  character !== undefined && /[0-9A-Za-z]/.test(character);

/** Whether a text holds a part with no letter or digit right before or after it. */
export function standsIn(text: string, part: string): boolean {
  let at = text.indexOf(part);
  while (at !== -1) {
    const alone =
      !isWordCharacter(text[at - 1]) &&
      !isWordCharacter(text[at + part.length]);
    if (alone) {
      return true;
    }
    at = text.indexOf(part, at + 1);
  }
  return false;
}

const textsOf = (value: JsonValue): readonly string[] =>
  placesOf(value).flatMap(place =>
    typeof place.value === 'string' ? [place.value] : [],
  );

/** The texts that belong to the connector or the vendor. */
function forbiddenOf(
  { connector, configured }: Subject,
  cases: readonly Case[],
): readonly string[] {
  const errors = cases
    .filter(({ fixture }) => !isSuccess(fixture.response.status))
    .flatMap(({ fixture }) => textsOf(fixture.response.body));
  const all = [
    connector.manifest.id,
    connector.manifest.name,
    ...configured.adapters.map(({ id }) => id),
    ...errors,
  ];
  return [...new Set(all.filter(text => text !== ''))];
}

function leaksOf(
  given: object,
  forbidden: readonly string[],
): readonly string[] {
  const texts = textsOf(toFields({ given }));
  return forbidden.filter(part => texts.some(text => standsIn(text, part)));
}

const message = (what: string, leaks: readonly string[]): string =>
  `${what} these texts of the connector or the vendor: ${leaks.join(', ')}.`;

const faultsOf = (
  path: string,
  what: string,
  leaks: readonly string[],
): readonly Issue[] =>
  leaks.length === 0 ? [] : [{ path, message: message(what, leaks) }];

/** Check 7, for one adapter: what each fixture gives, and the capabilities of the handle. */
export async function checkLeaks(
  subject: Subject,
  cases: readonly Case[],
): Promise<readonly Issue[]> {
  const forbidden = forbiddenOf(subject, cases);
  const mine = cases.filter(
    ({ adapterId }) => adapterId === subject.adapter.id,
  );
  const found = await Promise.all(
    mine.map(async one => {
      const { outcome } = await send(subject, one.object, one.fixture);
      return faultsOf(
        pathOf(one),
        'What it gives holds',
        leaksOf(outcome, forbidden),
      );
    }),
  );
  const own = faultsOf(
    `fixtures/${subject.adapter.id}`,
    'The capabilities of its handle hold',
    leaksOf(capabilitiesOf(subject.adapter), forbidden),
  );
  return [...found.flat(), ...own];
}
