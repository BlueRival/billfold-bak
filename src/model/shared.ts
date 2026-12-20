import { z } from 'zod';
import { CountryCode, Instant, RecordStatus, RemoteId } from './primitives';

/** The fields that every record has when it is read. */
export const RecordMeta = {
  id: RemoteId,
  /** Changes whenever the record does. Present only when the accounting system has one. */
  version: z.string().min(1).exactOptional(),
  createdAt: Instant.exactOptional(),
  updatedAt: Instant.exactOptional(),
};

/** The fields of a setup record, which can be taken out of use. */
export const SetupMeta = { ...RecordMeta, status: RecordStatus };

/** What an update of a setup record changes besides its own fields: archived takes it out of use. */
export const SetupChange = { status: RecordStatus };

export const Address = z
  .strictObject({
    kind: z.enum(['billing', 'shipping', 'other']),
    line1: z.string().exactOptional(),
    line2: z.string().exactOptional(),
    line3: z.string().exactOptional(),
    city: z.string().exactOptional(),
    /** A state, province or county. */
    region: z.string().exactOptional(),
    postalCode: z.string().exactOptional(),
    /** The name of the country, as it is stored in the company's books. */
    country: z.string().exactOptional(),
    countryCode: CountryCode.exactOptional(),
  })
  .readonly();
export type Address = z.infer<typeof Address>;

/** One option of one tracking category, for example the department "Sales". */
export const TrackingRef = z
  .strictObject({ categoryId: RemoteId, optionId: RemoteId })
  .readonly();
export type TrackingRef = z.infer<typeof TrackingRef>;

/** Whether the line amounts of a document include tax. */
export const TaxMode = z.enum(['exclusive', 'inclusive', 'none']);
export type TaxMode = z.infer<typeof TaxMode>;

export const Side = z.enum(['debit', 'credit']);
export type Side = z.infer<typeof Side>;
