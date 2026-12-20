import { z } from 'zod';
import { CurrencyCode } from './primitives';
import { Address, SetupChange, SetupMeta } from './shared';

const ContactFields = {
  /** The name to show. */
  name: z.string().min(1),
  isCustomer: z.boolean(),
  isVendor: z.boolean(),
  companyName: z.string().exactOptional(),
  firstName: z.string().exactOptional(),
  lastName: z.string().exactOptional(),
  /** As it is stored in the company's books. It may not be a valid address. */
  email: z.string().exactOptional(),
  phone: z.string().exactOptional(),
  website: z.string().exactOptional(),
  taxNumber: z.string().exactOptional(),
  currency: CurrencyCode.exactOptional(),
  /** The company's own reference for this contact. */
  accountNumber: z.string().exactOptional(),
  /** Read back in the order of their kinds: billing, shipping, other. */
  addresses: z.array(Address).readonly(),
};

/** A customer, a vendor, or both. */
export const Contact = z
  .strictObject({ ...SetupMeta, ...ContactFields })
  .readonly();
export type Contact = z.infer<typeof Contact>;

export const ContactCreate = z.strictObject(ContactFields).readonly();
export type ContactCreate = z.infer<typeof ContactCreate>;

export const ContactUpdate = z
  .strictObject({ ...ContactFields, ...SetupChange })
  .exactPartial()
  .readonly();
export type ContactUpdate = z.infer<typeof ContactUpdate>;
