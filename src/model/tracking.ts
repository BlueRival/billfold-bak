import { z } from 'zod';
import { RemoteId } from './primitives';
import { SetupMeta } from './shared';

export const TrackingKind = z.enum([
  'class',
  'department',
  'location',
  'project',
  'custom',
]);
export type TrackingKind = z.infer<typeof TrackingKind>;

/** A way in which the company splits its figures, for example by department. */
export const TrackingCategory = z
  .strictObject({ ...SetupMeta, name: z.string().min(1), kind: TrackingKind })
  .readonly();
export type TrackingCategory = z.infer<typeof TrackingCategory>;

/** One value of a tracking category, for example one department. */
export const TrackingOption = z
  .strictObject({
    ...SetupMeta,
    categoryId: RemoteId,
    name: z.string().min(1),
    parentId: RemoteId.exactOptional(),
  })
  .readonly();
export type TrackingOption = z.infer<typeof TrackingOption>;
