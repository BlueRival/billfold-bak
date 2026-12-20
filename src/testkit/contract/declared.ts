// The connector contract suite (.agents/connector-contract.md section 10.1) needs a fixture with a
// success answer for every operation that an adapter's capabilities declare.

import type { Adapter } from '../../contract/connector';
import { ObjectType } from '../../model/operations';
import { capabilitiesOf } from '../../runtime/capabilities';
import type { Issue } from '../../runtime/enforce';
import { isSuccess } from './fixtures';
import type { Case } from './fixtures';

/** The operations of an object of the adapter that no fixture with a success answer shows. */
function missingOf(
  adapter: Adapter,
  type: ObjectType,
  cases: readonly Case[],
): readonly Issue[] {
  const declared = capabilitiesOf(adapter).objects[type]?.operations ?? [];
  const shown = new Set(
    cases
      .filter(
        ({ adapterId, object, fixture }) =>
          adapterId === adapter.id &&
          object === type &&
          isSuccess(fixture.response.status),
      )
      .map(({ fixture }) => fixture.operation),
  );
  return declared
    .filter(operation => !shown.has(operation))
    .map(operation => ({
      path: `fixtures/${adapter.id}/${type}`,
      message: `No \`${operation}\` fixture has a success answer.`,
    }));
}

/** Each declared operation of each adapter that no fixture with a success answer shows. */
export const checkDeclared = (
  adapters: readonly Adapter[],
  cases: readonly Case[],
): readonly Issue[] =>
  adapters.flatMap(adapter =>
    ObjectType.options.flatMap(type => missingOf(adapter, type, cases)),
  );
