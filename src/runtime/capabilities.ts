import type { Adapter } from '../contract/connector';
import type { ObjectHandler } from '../contract/handlers';
import { ObjectType, Operation } from '../model/operations';
import type { Capabilities, ObjectCapabilities } from '../model/operations';
import type { Access } from '../model/options';

type Handler = ObjectHandler<never, never, never>;

/** The method of a handler that does each operation. */
export const METHODS = {
  list: 'list',
  get: 'get',
  create: 'create',
  update: 'update',
  void: 'void',
  delete: 'delete',
  list_deleted: 'listDeleted',
} as const satisfies Readonly<Record<Operation, keyof Handler>>;

const READS: readonly Operation[] = ['list', 'get', 'list_deleted'];

/** The operations that an adapter has a handler for. */
export function operationsOf(
  { ledger, objects }: Adapter,
  type: ObjectType,
): readonly Operation[] {
  if (type === 'ledger_line') {
    return ledger === undefined ? [] : ['list'];
  }
  const handler = objects[type];
  return handler === undefined
    ? []
    : Operation.options.filter(one => handler[METHODS[one]] !== undefined);
}

type Entry = Omit<ObjectCapabilities, 'operations'>;
type Entries = Readonly<Partial<Record<ObjectType, Entry>>>;

/** Adds the operations to each type of record, and leaves out a type that has none. */
function withOperations(
  entries: Entries,
  choose: (type: ObjectType) => readonly Operation[],
): Capabilities['objects'] {
  return Object.fromEntries(
    ObjectType.options.flatMap(type => {
      const entry = entries[type];
      const operations = choose(type);
      return entry === undefined || operations.length === 0
        ? []
        : [[type, { ...entry, operations }]];
    }),
  );
}

/** Everything that an adapter can do. Its operations follow from its handlers. */
export function capabilitiesOf(adapter: Adapter): Capabilities {
  const { capabilities } = adapter;
  return {
    ...capabilities,
    objects: withOperations(capabilities.objects, type =>
      operationsOf(adapter, type),
    ),
  };
}

/** What was found for a company, without what the adapter or the access does not allow. */
export function allowedOf(
  found: Capabilities,
  { adapter, access }: { readonly adapter: Adapter; readonly access: Access },
): Capabilities {
  const { objects } = found;
  return {
    ...found,
    objects: withOperations(objects, type => {
      const listed = objects[type]?.operations ?? [];
      return operationsOf(adapter, type).filter(
        one =>
          listed.includes(one) &&
          (access === 'read_write' || READS.includes(one)),
      );
    }),
  };
}
