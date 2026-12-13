// Wrong uses of billfold that must not compile. Each ends with a comment that says so, and
// lint/must-not-compile.mts checks that the compiler reports an error on each such line and
// on no other. It is type checked, never run.

import { LocalDate } from 'billfold';

export const checked: LocalDate = LocalDate.parse('2026-12-13');

export const unchecked: LocalDate = '2026-12-13'; // does not compile: nothing has checked the text
