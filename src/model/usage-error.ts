/** Thrown when the code that calls Billfold breaks a rule that the types state. */
export class BillfoldUsageError extends Error {
  override readonly name = 'BillfoldUsageError';
}
