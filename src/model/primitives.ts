import { z } from 'zod';

/** A calendar date with no time and no time zone, written `YYYY-MM-DD`. */
export const LocalDate = z.iso.date().brand<'LocalDate'>();
export type LocalDate = z.infer<typeof LocalDate>;
