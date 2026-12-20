import { z } from 'zod';
import { Decimal, RemoteId } from './primitives';
import { SetupChange, SetupMeta } from './shared';

export const ItemType = z.enum(['inventory', 'non_inventory', 'service']);
export type ItemType = z.infer<typeof ItemType>;

const ItemSide = z
  .strictObject({
    unitPrice: Decimal.exactOptional(),
    accountId: RemoteId.exactOptional(),
    taxRateId: RemoteId.exactOptional(),
    description: z.string().exactOptional(),
  })
  .readonly();

const ItemFields = {
  name: z.string().min(1),
  /** The stock keeping unit (SKU) or another short code. */
  code: z.string().exactOptional(),
  description: z.string().exactOptional(),
  type: ItemType,
  /** How the item is sold. */
  sales: ItemSide.exactOptional(),
  /** How the item is bought. */
  purchase: ItemSide.exactOptional(),
};

/** A product or a service that the company sells or buys. */
export const Item = z
  .strictObject({
    ...SetupMeta,
    ...ItemFields,
    quantityOnHand: Decimal.exactOptional(),
  })
  .readonly();
export type Item = z.infer<typeof Item>;

export const ItemCreate = z.strictObject(ItemFields).readonly();
export type ItemCreate = z.infer<typeof ItemCreate>;

export const ItemUpdate = z
  .strictObject({ ...ItemFields, ...SetupChange })
  .exactPartial()
  .readonly();
export type ItemUpdate = z.infer<typeof ItemUpdate>;
