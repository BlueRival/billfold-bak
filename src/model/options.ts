import { z } from 'zod';
import { TenantId } from './primitives';

const Choice = z
  .strictObject({ value: z.string(), label: z.string() })
  .readonly();

/** One option of a connector, for a settings form that works for every connector. */
export const ConfigField = z
  .strictObject({
    key: z.string().regex(/^[a-z][A-Za-z0-9]*$/),
    label: z.string().min(1),
    /** Where a person finds the value. */
    help: z.string().exactOptional(),
    /** Hide a `secret` when it is typed, and store it encrypted. */
    kind: z.enum(['text', 'secret', 'choice']),
    required: z.boolean(),
    /** The values to choose from, when the kind is `choice`. */
    choices: z.array(Choice).readonly().exactOptional(),
  })
  .readonly();
export type ConfigField = z.infer<typeof ConfigField>;

/** The options of a connector, by the `key` of each `ConfigField`. */
export const Options = z.record(z.string(), z.string()).readonly();
export type Options = z.infer<typeof Options>;

const Limit = {
  /** What the limit counts: one company, one sign-in, or the whole app. */
  scope: z.enum(['tenant', 'grant', 'app']),
  limit: z.int().positive(),
};

/** One limit on the requests to an accounting system. */
export const LimitRule = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('rate'),
      ...Limit,
      windowMs: z.int().positive(),
    })
    .readonly(),
  z.strictObject({ kind: z.literal('concurrency'), ...Limit }).readonly(),
  z.strictObject({ kind: z.literal('daily_quota'), ...Limit }).readonly(),
]);
export type LimitRule = z.infer<typeof LimitRule>;

/** What a sign-in is allowed to do. */
export const Access = z.enum(['read', 'read_write']);
export type Access = z.infer<typeof Access>;

/** Text to save and to pass back as it is. It is a secret: store it encrypted. */
export const SavedCredentials = z.string().min(1).brand<'SavedCredentials'>();
export type SavedCredentials = z.infer<typeof SavedCredentials>;

/** Text to keep on the server until the user comes back, and to pass back as it is. */
export const SignInSession = z.string().min(1).brand<'SignInSession'>();
export type SignInSession = z.infer<typeof SignInSession>;

/** A company that a sign-in reaches. */
export const Company = z
  .strictObject({ companyId: TenantId, name: z.string().exactOptional() })
  .readonly();
export type Company = z.infer<typeof Company>;

export const StartedSignIn = z
  .strictObject({
    /** Where to send the user. */
    url: z.url(),
    session: SignInSession,
  })
  .readonly();
export type StartedSignIn = z.infer<typeof StartedSignIn>;

export const FinishedSignIn = z
  .strictObject({
    credentials: SavedCredentials,
    companies: z.array(Company).min(1).readonly(),
  })
  .readonly();
export type FinishedSignIn = z.infer<typeof FinishedSignIn>;
