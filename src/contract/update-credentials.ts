import type { SavedCredentials } from '../model/options';

/** Takes the saved text and gives the text to save in its place. It never rejects. */
export type Refresh = (saved: SavedCredentials) => Promise<SavedCredentials>;

/**
 * Written by the host. It locks the saved credentials, reads them, calls `refresh` with them,
 * saves what it gives, and returns the same text. The lock must be able to last longer than 20
 * seconds, which is the longest that `refresh` takes.
 */
export type UpdateCredentials = (refresh: Refresh) => Promise<SavedCredentials>;
