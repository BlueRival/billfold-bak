import { z } from 'zod';
import { Instant, LocalDate, RemoteId } from './primitives';
import { ReportBasis, ReportKind } from './reports';

export const ObjectType = z.enum([
  'account',
  'contact',
  'item',
  'tax_rate',
  'tracking_category',
  'tracking_option',
  'invoice',
  'credit_note',
  'payment',
  'bill',
  'vendor_credit',
  'bill_payment',
  'journal_entry',
  'ledger_line',
]);
export type ObjectType = z.infer<typeof ObjectType>;

export const Operation = z.enum([
  'list',
  'get',
  'create',
  'update',
  'void',
  'delete',
  'list_deleted',
]);
export type Operation = z.infer<typeof Operation>;

const PageFields = {
  /** Where to go on: the `nextCursor` of the page before. */
  cursor: z.string().min(1).exactOptional(),
  /** A hint. A page can hold fewer items. */
  pageSize: z.int().min(1).max(1000).exactOptional(),
};

export const ListQuery = z
  .strictObject({
    modifiedSince: Instant.exactOptional(),
    ...PageFields,
    /** False when it is left out. */
    includeArchived: z.boolean().exactOptional(),
  })
  .readonly();
export type ListQuery = z.infer<typeof ListQuery>;

/** Asks for the records that were deleted since a moment. */
export const DeletedQuery = z
  .strictObject({ since: Instant, cursor: PageFields.cursor })
  .readonly();
export type DeletedQuery = z.infer<typeof DeletedQuery>;

export const LedgerQuery = z
  .strictObject({
    from: LocalDate,
    to: LocalDate,
    accountIds: z.array(RemoteId).readonly().exactOptional(),
    ...PageFields,
  })
  .readonly();
export type LedgerQuery = z.infer<typeof LedgerQuery>;

/** One page of a list. There are more pages when `nextCursor` is present. */
export type Page<T> = {
  readonly items: readonly T[];
  readonly nextCursor?: string;
};

/** The schema of one page of these items. */
export function page<T>(item: z.ZodType<T>): z.ZodType<Page<T>> {
  return z
    .strictObject({
      items: z.array(item).readonly(),
      nextCursor: z.string().min(1).exactOptional(),
    })
    .readonly();
}

export const UpdateOptions = z
  .strictObject({
    /** The update is refused when the record has another version by now. */
    expectedVersion: z.string().min(1).exactOptional(),
  })
  .readonly();
export type UpdateOptions = z.infer<typeof UpdateOptions>;

export const DeletedRecord = z
  .strictObject({ id: RemoteId, deletedAt: Instant.exactOptional() })
  .readonly();
export type DeletedRecord = z.infer<typeof DeletedRecord>;

/** What a connection can do with one field of a record. */
export const FieldCapability = z
  .strictObject({
    /** False when the field is never filled on read. */
    read: z.boolean(),
    create: z.enum(['required', 'optional', 'unsupported']),
    update: z.enum(['optional', 'unsupported']),
    /** The most characters a text field can hold, when there is a limit. */
    maxLength: z.int().positive().exactOptional(),
    /** The values that can be written, when not all of them can. */
    values: z.array(z.string()).readonly().exactOptional(),
    /** Fields beside it, by path, that cannot be written when it is. */
    excludes: z.array(z.string().min(1)).readonly().exactOptional(),
    /** Fields beside it, by path, that a new record must have when it has this one. */
    needs: z.array(z.string().min(1)).readonly().exactOptional(),
    /** The most entries a list field can hold, when there is a limit. */
    maxItems: z.int().positive().exactOptional(),
    /** The path of a top-level field whose value this field must have. */
    equals: z.string().min(1).exactOptional(),
  })
  .readonly();
export type FieldCapability = z.infer<typeof FieldCapability>;

/** Narrower fields for the records that have every value in `when`, for example the contacts that are vendors. */
export const FieldCase = z
  .strictObject({
    /** By the name of a top-level field. */
    when: z.record(z.string(), z.union([z.string(), z.boolean()])).readonly(),
    /** They replace the entries of the object that have the same path. */
    fields: z.record(z.string(), FieldCapability).readonly(),
  })
  .readonly();
export type FieldCase = z.infer<typeof FieldCase>;

/** What a connection can do with one type of record. */
export const ObjectCapabilities = z
  .strictObject({
    operations: z.array(Operation).readonly(),
    /** By the path of the field, for example `memo` or `lines.discountPercent`. */
    fields: z.record(z.string(), FieldCapability).readonly(),
    /** Left out when every record has the same fields. Applied in order. */
    cases: z.array(FieldCase).readonly().exactOptional(),
    /** Empty for a record that has no `post`. */
    createModes: z.array(z.enum(['draft', 'posted'])).readonly(),
    modifiedSince: z.enum(['reliable', 'best_effort', 'none']),
    /** How many days back deleted records are listed, when there is a limit. */
    deletedWithinDays: z.int().positive().exactOptional(),
    /** True when `expectedVersion` is checked. */
    optimisticConcurrency: z.boolean(),
  })
  .readonly();
export type ObjectCapabilities = z.infer<typeof ObjectCapabilities>;

export const ReportCapabilities = z
  .strictObject({
    basis: z.array(ReportBasis).readonly(),
    /** `false` when the report is made for today only. */
    anyDay: z.boolean(),
  })
  .readonly();
export type ReportCapabilities = z.infer<typeof ReportCapabilities>;

/** Everything that one connection can do. What it does not name is not supported. */
export const Capabilities = z
  .strictObject({
    /** `combined` when one contact can be both a customer and a vendor. */
    contactRoles: z.enum(['combined', 'separate']),
    currencies: z.enum(['home_only', 'any']),
    objects: z.partialRecord(ObjectType, ObjectCapabilities).readonly(),
    reports: z.partialRecord(ReportKind, ReportCapabilities).readonly(),
  })
  .readonly();
export type Capabilities = z.infer<typeof Capabilities>;
