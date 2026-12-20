import type { Limit } from '../contract/limiter';
import type { LimitRule, Options } from '../model/options';
import { sha256 } from './secrets';

/** Whose requests count together: the name of each scope that a rule can have. */
export type LimitOwner = Readonly<Record<LimitRule['scope'], string>> & {
  readonly connectorId: string;
};

/** Names the app that the options belong to, without showing them. */
export function nameApp(options: Options): string {
  const entries = Object.entries(options).toSorted(([a], [b]) =>
    a < b ? -1 : 1,
  );
  return sha256(JSON.stringify(entries));
}

/** Gives each rule the key of what it counts. Nothing waits for a daily quota. */
export function keyLimits(
  rules: readonly LimitRule[],
  owner: LimitOwner,
): readonly Limit[] {
  return rules.flatMap(rule => {
    if (rule.kind === 'daily_quota') {
      return [];
    }
    const { kind, scope } = rule;
    const window = rule.kind === 'rate' ? [String(rule.windowMs)] : [];
    const parts = [owner.connectorId, scope, owner[scope], kind, ...window];
    return [{ key: parts.join(':'), rule }];
  });
}
