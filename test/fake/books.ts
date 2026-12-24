import type { Clock } from '../../src/contract/clock';
import type { RecordType } from '../../src/model/objects';
import {
  allocationsOf,
  balanceOf,
  isSetup,
  isUnaccounted,
  itemsOf,
  omit,
  show,
} from './rows';
import type { Kept, Row } from './rows';

/** Why the fake accounting system refuses a change, in its own codes. */
export type Refusal =
  | 'MISSING'
  | 'STALE'
  | 'SAME_NAME'
  | 'SAME_NUMBER'
  | 'TOO_MUCH'
  | 'COUNTED'
  | 'NO_ACCOUNT';

interface Deleted {
  readonly type: RecordType;
  readonly id: string;
  readonly deletedAt: string;
}

export interface Target {
  readonly type: RecordType;
  readonly id: string;
  /** The change is refused when the record has another version. */
  readonly version?: string | undefined;
}

const isNamed = (type: RecordType): boolean =>
  ['account', 'contact', 'item'].includes(type);

const stateOf = (type: RecordType, { post }: Row): Kept['state'] => {
  const written = post === false ? 'draft' : 'posted';
  return isSetup(type) ? 'active' : written;
};

/** The state of a record after an update: a status archives a setup record, post posts a draft. */
function stateAfter(old: Kept, changes: Row): Kept['state'] {
  const { status, post } = changes;
  if (status === 'active' || status === 'archived') {
    return status;
  }
  return post === undefined ? old.state : stateOf(old.type, changes);
}

/** The books of one company, in memory. */
export class FakeBooks {
  readonly #clock: Clock;
  #kept: readonly Kept[] = [];
  #deleted: readonly Deleted[] = [];
  #changes = 0;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  get all(): readonly Kept[] {
    return this.#kept;
  }

  get deleted(): readonly Deleted[] {
    return this.#deleted;
  }

  list(type: RecordType): readonly Kept[] {
    return this.#kept.filter(one => one.type === type);
  }

  find({ type, id }: Target): Kept | undefined {
    return this.#kept.find(one => one.type === type && one.id === id);
  }

  show(one: Kept): Row {
    return show(one, this.#kept);
  }

  create(type: RecordType, input: Row): Kept | Refusal {
    const now = this.#next();
    return this.#save({
      type,
      id: `${type.slice(0, 3)}_${String(this.#changes)}`,
      state: stateOf(type, input),
      version: 1,
      createdAt: now,
      updatedAt: now,
      fields: omit(input, 'post'),
    });
  }

  update(target: Target, changes: Row): Kept | Refusal {
    return this.#change(target, old => ({
      ...old,
      state: stateAfter(old, changes),
      fields: { ...old.fields, ...omit(omit(changes, 'post'), 'status') },
    }));
  }

  void(target: Target): Kept | Refusal {
    return this.#change(target, old => ({ ...old, state: 'void' }));
  }

  /** Takes a setup record out of use. */
  archive(target: Target): Kept | Refusal {
    return this.#change(target, old => ({ ...old, state: 'archived' }));
  }

  delete(target: Target): Refusal | undefined {
    const old = this.#read(target);
    if (typeof old === 'string') {
      return old;
    }
    const { type, id } = target;
    this.#kept = this.#kept.filter(one => one !== old);
    this.#deleted = [...this.#deleted, { type, id, deletedAt: this.#next() }];
    return undefined;
  }

  /** Each change is one second later than the one before it. */
  #next(): string {
    this.#changes += 1;
    const time = this.#clock.now() + this.#changes * 1000;
    return new Date(time).toISOString();
  }

  #read(target: Target): Kept | Refusal {
    const old = this.find(target);
    if (old === undefined) {
      return 'MISSING';
    }
    const { version = String(old.version) } = target;
    return version === String(old.version) ? old : 'STALE';
  }

  #change(target: Target, change: (old: Kept) => Kept): Kept | Refusal {
    const old = this.#read(target);
    return typeof old === 'string'
      ? old
      : this.#save({
          ...change(old),
          version: old.version + 1,
          updatedAt: this.#next(),
        });
  }

  #save(one: Kept): Kept | Refusal {
    const others = this.#kept.filter(({ id }) => id !== one.id);
    const refusal =
      this.#findSame(one, others) ??
      this.#findTooMuch(one, others) ??
      this.#findCounted(one, others) ??
      this.#findNoAccount(one, others);
    if (refusal !== undefined) {
      return refusal;
    }
    this.#kept =
      others.length === this.#kept.length
        ? [...others, one]
        : this.#kept.map(old => (old.id === one.id ? one : old));
    return one;
  }

  #findSame(
    { type, fields }: Kept,
    others: readonly Kept[],
  ): Refusal | undefined {
    const key = isNamed(type) ? 'name' : 'number';
    const value = fields[key];
    const isSame = others.some(
      one => one.type === type && one.fields[key] === value,
    );
    const refusal = key === 'name' ? 'SAME_NAME' : 'SAME_NUMBER';
    return value !== undefined && isSame ? refusal : undefined;
  }

  #findTooMuch({ fields }: Kept, others: readonly Kept[]): Refusal | undefined {
    const isTooMuch = allocationsOf(fields).some(({ documentId, amount }) => {
      const paid = others.find(({ id }) => id === documentId);
      return paid === undefined || balanceOf(paid, others) < amount;
    });
    return isTooMuch ? 'TOO_MUCH' : undefined;
  }

  // Like a system that counts stock from a start date: a line of a counted item is refused.
  #findCounted({ fields }: Kept, others: readonly Kept[]): Refusal | undefined {
    const items = itemsOf(fields);
    const isCounted = others.some(
      ({ id, fields: item }) =>
        items.includes(id) && item['quantityOnHand'] !== undefined,
    );
    return isCounted ? 'COUNTED' : undefined;
  }

  // Like a system that takes the account of a line from its item: one without an account is refused.
  #findNoAccount(
    { fields }: Kept,
    others: readonly Kept[],
  ): Refusal | undefined {
    const items = itemsOf(fields);
    const isBare = others.some(
      ({ id, fields: item }) => items.includes(id) && isUnaccounted(item),
    );
    return isBare ? 'NO_ACCOUNT' : undefined;
  }
}
