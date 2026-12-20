// The company that a handle reads before a write, given by the company fixture of the adapter.

import { CompanyInfo } from '../../model/company';
import { ok } from '../../model/result';
import type { Subject } from './answers';
import { isSuccess } from './fixtures';
import type { Case } from './fixtures';
import { send } from './request';

/**
 * The subject with an adapter that gives, without a request, the company that its first company
 * fixture with a success answer maps to. A write reads the company for its home currency, and
 * the answer of the write's own fixture is not a company. Without such a fixture, the subject
 * is as it was.
 */
export async function withCompany(
  subject: Subject,
  cases: readonly Case[],
): Promise<Subject> {
  const { adapter } = subject;
  const one = cases.find(
    ({ adapterId, object, fixture }) =>
      adapterId === adapter.id &&
      object === 'company' &&
      fixture.operation === 'get' &&
      isSuccess(fixture.response.status),
  );
  if (one === undefined) {
    return subject;
  }
  const { outcome } = await send(subject, one.object, one.fixture);
  const company = CompanyInfo.safeParse(outcome.ok ? outcome.value : {});
  return company.success
    ? {
        ...subject,
        adapter: {
          ...adapter,
          company: { get: async () => await Promise.resolve(ok(company.data)) },
        },
      }
    : subject;
}
