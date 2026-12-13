import { z } from 'zod';
import { CountryCode, CurrencyCode, TenantId } from './primitives';

/** The company whose books a connection reads and writes. */
export const CompanyInfo = z
  .strictObject({
    tenantId: TenantId,
    name: z.string().min(1),
    legalName: z.string().exactOptional(),
    homeCurrency: CurrencyCode,
    countryCode: CountryCode.exactOptional(),
    fiscalYearStartMonth: z.int().min(1).max(12),
    fiscalYearStartDay: z.int().min(1).max(31),
    taxNumber: z.string().exactOptional(),
    /** The IANA name, for example `America/Denver`. */
    timeZone: z.string().exactOptional(),
    multiCurrency: z.boolean().exactOptional(),
  })
  .readonly();
export type CompanyInfo = z.infer<typeof CompanyInfo>;
