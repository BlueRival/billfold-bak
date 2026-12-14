import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { GrantId } from '../model/primitives';

const VERIFIER_BYTES = 32;

/** The SHA-256 of a text, in letters, digits, "-" and "_". */
export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('base64url');
}

/** A text that nobody can guess. It is 43 characters long, as a PKCE verifier must be. */
export function createVerifier(): string {
  return randomBytes(VERIFIER_BYTES).toString('base64url');
}

export function createGrantId(): GrantId {
  return GrantId.parse(randomUUID());
}
