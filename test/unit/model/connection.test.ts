import { describe, expect, it } from 'vitest';
import {
  CredentialsPayload,
  SessionPayload,
} from '../../../src/model/credentials';
import {
  ConfigField,
  FinishedSignIn,
  LimitRule,
  Options,
  StartedSignIn,
} from '../../../src/model/options';

describe('what a host sees', () => {
  it('accepts an option of every kind, and refuses a key with a dash', () => {
    const field = { key: 'clientId', label: 'Client ID', required: true };
    const choices = [{ value: 'eu', label: 'Europe' }];
    expect(ConfigField.safeParse({ ...field, kind: 'text' }).success).toBe(
      true,
    );
    expect(
      ConfigField.safeParse({ ...field, kind: 'choice', choices }).success,
    ).toBe(true);
    const dash = { ...field, kind: 'text', key: 'client-id' };
    expect(ConfigField.safeParse(dash).success).toBe(false);
  });

  it('takes options as text only', () => {
    expect(Options.safeParse({ clientId: 'abc' }).success).toBe(true);
    expect(Options.safeParse({ port: 1 }).success).toBe(false);
  });

  it('refuses a limit of zero, and a rate with no window', () => {
    const rate = { kind: 'rate', scope: 'tenant', limit: 60, windowMs: 60000 };
    const { windowMs: _windowMs, ...noWindow } = rate;
    expect(LimitRule.parse(rate)).toEqual(rate);
    expect(LimitRule.safeParse({ ...rate, limit: 0 }).success).toBe(false);
    expect(LimitRule.safeParse(noWindow).success).toBe(false);
    const daily = { kind: 'daily_quota', scope: 'app', limit: 5000 };
    expect(LimitRule.parse(daily)).toEqual(daily);
  });

  it('describes a sign-in that started and one that finished', () => {
    const started = { url: 'https://example.com/sign-in', session: 's' };
    const finished = { credentials: 'c', companies: [{ companyId: '1' }] };
    expect(StartedSignIn.parse(started)).toEqual(started);
    expect(FinishedSignIn.parse(finished)).toEqual(finished);
    const none = { ...finished, companies: [] };
    expect(FinishedSignIn.safeParse(none).success).toBe(false);
  });
});

describe('what is inside the saved text', () => {
  const saved = {
    layout: 1,
    connectorId: 'books',
    grantId: 'grant-1',
    access: 'read',
    credentials: {
      accessToken: 'token',
      accessTokenExpiresAt: '2026-12-13T08:10:00Z',
      attributes: {},
    },
    tenants: [{ tenantId: 'company-1', attributes: { region: 'eu' } }],
  };
  const session = {
    layout: 1,
    connectorId: 'books',
    access: 'read_write',
    redirectUri: 'https://example.com/back',
    pkceVerifier: 'v'.repeat(43),
    expiresAt: '2026-12-13T08:10:00Z',
  };

  it('reads what it wrote', () => {
    expect(CredentialsPayload.parse(saved)).toEqual(saved);
    expect(SessionPayload.parse(session)).toEqual(session);
  });

  it('refuses a layout that this release does not know', () => {
    expect(CredentialsPayload.safeParse({ ...saved, layout: 2 }).success).toBe(
      false,
    );
    expect(SessionPayload.safeParse({ ...session, layout: 2 }).success).toBe(
      false,
    );
  });

  it('refuses a PKCE verifier shorter than the standard allows', () => {
    const short = { ...session, pkceVerifier: 'v'.repeat(42) };
    expect(SessionPayload.safeParse(short).success).toBe(false);
  });
});
