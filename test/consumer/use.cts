// A user's file that loads billfold with require. It is type checked, never run.

import { LocalDate } from '@billfold/server';
import { createError } from '@billfold/server/connector';

const date: LocalDate = LocalDate.parse('2026-12-13');
const text: string = date;
console.error(text);
console.error(createError('not_found').message);
