// What is inside the text of SavedCredentials and SignInSession. Core and connectors read it.
// A host never does, so nothing here is exported from the package's main entry.

import { z } from 'zod';
import { Access } from './options';
import { ConnectorId, GrantId, Instant, TenantId } from './primitives';

// Values that only the connector understands. It checks them with a schema of its own.
const Attributes = z.record(z.string(), z.string()).readonly();

export const Credentials = z
  .strictObject({
    accessToken: z.string().min(1),
    accessTokenExpiresAt: Instant,
    refreshToken: z.string().min(1).exactOptional(),
    refreshTokenExpiresAt: Instant.exactOptional(),
    scopes: z.array(z.string()).readonly().exactOptional(),
    attributes: Attributes,
  })
  .readonly();
export type Credentials = z.infer<typeof Credentials>;

/** Names one version of one accounting system's API, as the connector counts them. */
export const AdapterId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]{0,39}$/)
  .brand<'AdapterId'>();
export type AdapterId = z.infer<typeof AdapterId>;

/** A company as the connector sees it. */
export const Tenant = z
  .strictObject({
    tenantId: TenantId,
    name: z.string().exactOptional(),
    attributes: Attributes,
  })
  .readonly();
export type Tenant = z.infer<typeof Tenant>;

/** What is inside SavedCredentials. */
export const CredentialsPayload = z
  .strictObject({
    layout: z.literal(1),
    /** The connector that signed in. */
    connectorId: ConnectorId,
    grantId: GrantId,
    access: Access,
    credentials: Credentials,
    tenants: z.array(Tenant).min(1).readonly(),
  })
  .readonly();
export type CredentialsPayload = z.infer<typeof CredentialsPayload>;

/** What is inside SignInSession. */
export const SessionPayload = z
  .strictObject({
    layout: z.literal(1),
    connectorId: ConnectorId,
    access: Access,
    redirectUri: z.url(),
    pkceVerifier: z.string().min(43).max(128).exactOptional(),
    expiresAt: Instant,
  })
  .readonly();
export type SessionPayload = z.infer<typeof SessionPayload>;
