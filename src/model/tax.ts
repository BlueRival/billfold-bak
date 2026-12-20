import { z } from 'zod';
import { Decimal } from './primitives';
import { SetupMeta } from './shared';

export const TaxRate = z
  .strictObject({
    ...SetupMeta,
    name: z.string().min(1),
    code: z.string().exactOptional(),
    /** The rate in effect: `8.25` is 8.25 percent. */
    ratePercent: Decimal,
    appliesTo: z
      .array(z.enum(['sales', 'purchases']))
      .readonly()
      .exactOptional(),
  })
  .readonly();
export type TaxRate = z.infer<typeof TaxRate>;
