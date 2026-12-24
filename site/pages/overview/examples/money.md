## Amounts without rounding

Billfold keeps every amount as a whole number of the currency's smallest unit, so totals never drift by a cent. An
amount the currency cannot hold is refused, not rounded.

```javascript Example of billfold
import { fromMinorUnits, toMinorUnits } from '@billfold/server';

const price = toMinorUnits('19.99', 'USD');
console.log(price);
// { ok: true, value: 1999 }

console.log(fromMinorUnits(1999, 'USD'));
// { ok: true, value: '19.99' }

console.log(toMinorUnits('19.99', 'JPY').ok);
// false
```
