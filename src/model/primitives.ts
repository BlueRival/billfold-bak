import { z } from 'zod';

/** The short name of a connector. It is also the last part of its package name. */
export const ConnectorId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,39}$/)
  .brand<'ConnectorId'>();
export type ConnectorId = z.infer<typeof ConnectorId>;

/** Names one sign-in. It stays the same through every refresh of its credentials. */
export const GrantId = z.string().min(1).max(128).brand<'GrantId'>();
export type GrantId = z.infer<typeof GrantId>;

/** Names one company that a sign-in reaches. Opaque: never take it apart. */
export const TenantId = z.string().min(1).max(256).brand<'TenantId'>();
export type TenantId = z.infer<typeof TenantId>;

/** Names one record in a company's books. Opaque: never take it apart. */
export const RemoteId = z.string().min(1).max(256).brand<'RemoteId'>();
export type RemoteId = z.infer<typeof RemoteId>;

/** A currency by its ISO 4217 code of three capital letters, for example `USD`. */
export const CurrencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .brand<'CurrencyCode'>();
export type CurrencyCode = z.infer<typeof CurrencyCode>;

/** A country by its ISO 3166-1 code of two capital letters, for example `US`. */
export const CountryCode = z
  .string()
  .regex(/^[A-Z]{2}$/)
  .brand<'CountryCode'>();
export type CountryCode = z.infer<typeof CountryCode>;

/**
 * An amount of money as a whole number of the currency's smallest unit: 1234 is 12.34 USD,
 * 1234 JPY or 1.234 BHD. Only numbers that are exact are accepted.
 */
export const MinorAmount = z.int();
export type MinorAmount = z.infer<typeof MinorAmount>;

/** A number written as text, for example `-0.5` or `8.25`. No exponent and no plus sign. */
export const Decimal = z
  .string()
  .regex(/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/)
  .brand<'Decimal'>();
export type Decimal = z.infer<typeof Decimal>;

/** A calendar date with no time and no time zone, written `YYYY-MM-DD`. */
export const LocalDate = z.iso.date().brand<'LocalDate'>();
export type LocalDate = z.infer<typeof LocalDate>;

/**
 * A moment in time in UTC, to the second or the millisecond, for example
 * `2026-12-13T07:10:00Z`.
 */
export const Instant = z.iso
  .datetime()
  .regex(/:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$/)
  .brand<'Instant'>();
export type Instant = z.infer<typeof Instant>;

/** Whether a record is in use, or kept only for its history. */
export const RecordStatus = z.enum(['active', 'archived']);
export type RecordStatus = z.infer<typeof RecordStatus>;
