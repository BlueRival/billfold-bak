// What a connection cannot do with a call, apart from the table of fields that `enforce` reads.

import type { JsonValue } from '../contract/http';
import type { DeletedQuery } from '../contract/handlers';
import type {
  Capabilities,
  ListQuery,
  ObjectCapabilities,
  UpdateOptions,
} from '../model/operations';
import type { Issue } from './enforce';

type Fields = Readonly<Record<string, JsonValue>>;

const DAY_MS = 86_400_000;

/** Where a contact is a customer or a vendor, one that is both or neither cannot be written. */
export function findRoleProblem(
  { isCustomer, isVendor }: Fields,
  roles: Capabilities['contactRoles'],
): readonly Issue[] {
  const isOne = typeof isCustomer !== 'boolean' || isCustomer !== isVendor;
  if (roles === 'combined' || isOne) {
    return [];
  }
  const message =
    'A contact of this connection is either a customer or a vendor.';
  return ['isCustomer', 'isVendor'].map(path => ({ path, message }));
}

/** For a connection that writes the home currency only. */
export function findForeignCurrency(
  { currency }: Fields,
  home: string,
): readonly Issue[] {
  const message = `This connection can write only the home currency, ${home}.`;
  return currency === undefined || currency === home
    ? []
    : [{ path: 'currency', message }];
}

export function findUntracked(
  { modifiedSince }: ListQuery,
  can: Pick<ObjectCapabilities, 'modifiedSince'>,
): readonly Issue[] {
  const message = 'This connection cannot list by the time of the last change.';
  return modifiedSince === undefined || can.modifiedSince !== 'none'
    ? []
    : [{ path: 'modifiedSince', message }];
}

export function findTooOld(
  { since }: DeletedQuery,
  { deletedWithinDays = Infinity }: Partial<ObjectCapabilities>,
  now: number,
): readonly Issue[] {
  const days = String(deletedWithinDays);
  const message = `This connection lists deleted records of the last ${days} days.`;
  return now - Date.parse(since) <= deletedWithinDays * DAY_MS
    ? []
    : [{ path: 'since', message }];
}

export function findUnversioned(
  { expectedVersion }: UpdateOptions,
  can: Pick<ObjectCapabilities, 'optimisticConcurrency'>,
): readonly Issue[] {
  const message = 'This connection cannot check the version of a record.';
  return expectedVersion === undefined || can.optimisticConcurrency
    ? []
    : [{ path: 'expectedVersion', message }];
}
