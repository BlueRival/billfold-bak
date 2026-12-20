import { describe, expect, it } from 'vitest';
import type { Adapter, Connector } from '../../src/contract/connector';
import type { HttpClient } from '../../src/contract/http';
import { CompanyInfo } from '../../src/model/company';
import { createError } from '../../src/model/errors';
import { err, ok } from '../../src/model/result';
import { ListQuery } from '../../src/model/operations';
import { RemoteId } from '../../src/model/primitives';
import { runConnectorContract } from '../../src/testkit/contract/run';
import { fullBooks, smallBooks } from '../fake/connectors';

const FIXTURES = 'test/contract/fixtures/small-books';
const { connector, options } = smallBooks().target;

/** Gives the company whatever the answer says. */
const deaf = (adapter: Adapter): Adapter => ({
  ...adapter,
  company: {
    get: async () =>
      await Promise.resolve(
        ok(
          CompanyInfo.parse({
            tenantId: 'company-1',
            name: 'Corner Shop',
            homeCurrency: 'EUR',
            countryCode: 'IE',
            fiscalYearStartMonth: 1,
            fiscalYearStartDay: 1,
          }),
        ),
      ),
  },
});

/** The connector, with each of its adapters changed. */
const changed = (
  change: (adapter: Adapter) => Adapter,
  base: Connector = connector,
): Connector => ({
  ...base,
  configure: given => {
    const configured = base.configure(given);
    if (!configured.ok) {
      return configured;
    }
    const [first, ...rest] = configured.value.adapters;
    return ok({
      ...configured.value,
      adapters: [change(first), ...rest.map(change)],
    });
  },
});

/** Reads one contact, by an id that has a structure of its own, and nothing else. */
const named = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const declared = adapter.capabilities.objects.contact;
  return {
    ...adapter,
    capabilities: {
      ...adapter.capabilities,
      objects: declared === undefined ? {} : { contact: declared },
      reports: {},
    },
    objects:
      contact?.get === undefined
        ? {}
        : {
            contact: {
              get: async (ctx, id) =>
                id === 'contact:12' && contact.get !== undefined
                  ? await contact.get(ctx, id)
                  : err(createError('not_found')),
            },
          },
  };
};

type Get = NonNullable<NonNullable<Adapter['objects']['contact']>['get']>;

/** The adapter of `named`, whose read of one contact `read` wraps. */
const reading =
  (read: (get: Get, adapter: Adapter) => Get) =>
  (adapter: Adapter): Adapter => {
    const shown = named(adapter);
    const { contact } = shown.objects;
    const get = contact?.get?.bind(contact);
    return get === undefined
      ? shown
      : { ...shown, objects: { contact: { get: read(get, adapter) } } };
  };

/** Lists the contacts before it reads one, so each read sends two requests. */
const askingFirst =
  (get: Get, adapter: Adapter): Get =>
  async (ctx, id) => {
    const { contact } = adapter.objects;
    const page =
      contact?.list === undefined
        ? err(createError('unsupported'))
        : await contact.list(ctx, ListQuery.parse({}));
    return page.ok ? await get(ctx, id) : page;
  };

const asksFirst = reading(askingFirst);

/** Reads the contact once more after `askingFirst`, so each read sends three requests. */
const asksFirstReadsTwice = reading((get, adapter) => {
  const asked = askingFirst(get, adapter);
  return async (ctx, id) => {
    const first = await asked(ctx, id);
    return first.ok ? await get(ctx, id) : first;
  };
});

/** Lists contacts, and does nothing else. */
const listsContacts = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const declared = adapter.capabilities.objects.contact;
  return {
    ...adapter,
    capabilities: {
      ...adapter.capabilities,
      objects: declared === undefined ? {} : { contact: declared },
      reports: {},
    },
    objects:
      contact?.list === undefined
        ? {}
        : {
            contact: {
              list: async (ctx, query) =>
                contact.list === undefined
                  ? err(createError('unsupported'))
                  : await contact.list(ctx, query),
            },
          },
  };
};

/** Has no records at all, only the company. */
const bare = (adapter: Adapter): Adapter => ({
  ...adapter,
  capabilities: { ...adapter.capabilities, objects: {} },
  objects: {},
});

/** Keeps only the contacts and the ledger, the objects that the full-books fixtures cover. */
const contactsAndLedger = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const { objects } = adapter.capabilities;
  return {
    ...adapter,
    capabilities: {
      ...adapter.capabilities,
      objects: {
        ...(objects.contact === undefined ? {} : { contact: objects.contact }),
        ...(objects.ledger_line === undefined
          ? {}
          : { ledger_line: objects.ledger_line }),
      },
      // The reports need lists that this adapter no longer has.
      reports: {},
    },
    objects: contact === undefined ? {} : { contact },
  };
};

/** Says that a name may have no characters at all, which no capability may say. */
const unfit = (adapter: Adapter): Adapter => {
  const { capabilities } = adapter;
  const { contact } = capabilities.objects;
  return contact === undefined
    ? adapter
    : {
        ...adapter,
        capabilities: {
          ...capabilities,
          objects: {
            ...capabilities.objects,
            contact: {
              ...contact,
              fields: {
                name: {
                  read: true,
                  create: 'optional',
                  update: 'optional',
                  maxLength: 0,
                },
              },
            },
          },
        },
      };
};

/** Sends every request as one that must not be sent twice. */
const once = (http: HttpClient): HttpClient => ({
  json: async (request, schema, classify) =>
    await http.json({ ...request, retrySafe: false }, schema, classify),
  text: async (request, classify) =>
    await http.text({ ...request, retrySafe: false }, classify),
});

/** Reads a contact with a request that may not be sent again. */
const careless = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const get = contact?.get?.bind(contact);
  return contact === undefined || get === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            get: async (ctx, id) =>
              await get({ ...ctx, http: once(ctx.http) }, id),
          },
        },
      };
};

/** Gives the cursor it was asked with as the next one when the answer has none. */
const sticky = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const list = contact?.list?.bind(contact);
  return contact === undefined || list === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            list: async (ctx, asked) => {
              const page = await list(ctx, asked);
              return page.ok && asked.cursor !== undefined
                ? ok({ ...page.value, nextCursor: asked.cursor })
                : page;
            },
          },
        },
      };
};

/** Counts its requests in the next cursor, so the cursor changes though the answer does not. */
const drifting = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const list = contact?.list?.bind(contact);
  return contact === undefined || list === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            list: async (ctx, { cursor, ...asked }) => {
              const [count = '0', inner] = cursor?.split('~') ?? [];
              const page = await list(
                ctx,
                inner === undefined ? asked : { ...asked, cursor: inner },
              );
              const next = page.ok ? page.value.nextCursor : undefined;
              return page.ok && next !== undefined
                ? ok({
                    ...page.value,
                    nextCursor: `${String(Number(count) + 1)}~${next}`,
                  })
                : page;
            },
          },
        },
      };
};

/** Gives no next cursor when it was asked with one. */
const forgetful = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const list = contact?.list?.bind(contact);
  return contact === undefined || list === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            list: async (ctx, asked) => {
              const page = await list(ctx, asked);
              return page.ok && asked.cursor !== undefined
                ? ok({ items: page.value.items })
                : page;
            },
          },
        },
      };
};

/** Leaves the email out of a contact that it creates. */
const mute = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const create = contact?.create?.bind(contact);
  return contact === undefined || create === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            create: async (ctx, { email: _email, ...rest }) =>
              await create(ctx, rest),
          },
        },
      };
};

/** Sends the email of a contact that it creates in the address of the request, not in its body. */
const addressed = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const create = contact?.create?.bind(contact);
  return contact === undefined || create === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            create: async (ctx, { email, ...rest }) =>
              await create(
                {
                  ...ctx,
                  http: {
                    json: async (request, schema, classify) =>
                      await ctx.http.json(
                        { ...request, url: `${request.url}/${email ?? ''}` },
                        schema,
                        classify,
                      ),
                    text: async (request, classify) =>
                      await ctx.http.text(request, classify),
                  },
                },
                rest,
              ),
          },
        },
      };
};

/** Puts the id of the adapter in the name of a contact it reads. */
const chatty = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const get = contact?.get?.bind(contact);
  return contact === undefined || get === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            get: async (ctx, id) => {
              const read = await get(ctx, id);
              return read.ok
                ? ok({ ...read.value, name: `Ada (${adapter.id})` })
                : read;
            },
          },
        },
      };
};

/** Gives another id for a contact that adapter v1 updates. */
const renumbered = (adapter: Adapter): Adapter => {
  const { contact } = adapter.objects;
  const update = contact?.update?.bind(contact);
  return adapter.id !== 'v1' || contact === undefined || update === undefined
    ? adapter
    : {
        ...adapter,
        objects: {
          ...adapter.objects,
          contact: {
            ...contact,
            update: async (ctx, id, body, given) => {
              const updated = await update(ctx, id, body, given);
              return updated.ok
                ? ok({ ...updated.value, id: RemoteId.parse('8') })
                : updated;
            },
          },
        },
      };
};

describe('the connector contract suite', () => {
  it('finds no fault in a connector that keeps the contract', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: connector },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([]);
  });

  it('calls a record by the id that its fixture names', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(named) },
      options,
      fixtures: 'test/contract/fixtures/named',
    });
    expect(faults).toEqual([]);
  });

  it('needs no next cursor of a list whose page holds every record', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(listsContacts) },
      options,
      fixtures: 'test/contract/fixtures/complete',
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/cut.json',
        message: 'A page that holds every record has no next cursor.',
      },
    ]);
  });

  it('does not repeat the answer of a page whose next cursor comes from the request', async () => {
    const faults = await runConnectorContract({
      module: {
        forgetfulBooks: changed(page => forgetful(listsContacts(page))),
      },
      options,
      fixtures: 'test/contract/fixtures/from-request',
    });
    expect(faults).toEqual([]);
  });

  it('answers each request of an operation in turn', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(asksFirst) },
      options,
      fixtures: 'test/contract/fixtures/in-turn',
    });
    expect(faults).toEqual([]);
  });

  it('calls every operation that a fixture can name', async () => {
    const full = fullBooks().target;
    const faults = await runConnectorContract({
      module: { fullBooks: changed(contactsAndLedger, full.connector) },
      options: full.options,
      fixtures: 'test/contract/fixtures/full-books',
    });
    expect(faults).toEqual([]);
  });
});

describe('the connector contract suite on faults', () => {
  it('gives each answer that does not map as the fixture says', async () => {
    const faults = await runConnectorContract({
      module: { deafBooks: changed(deaf) },
      options,
      fixtures: 'test/contract/fixtures/broken',
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/company/deaf.json',
        message: 'It must give an error, and it gives a value.',
      },
      {
        path: 'fixtures/v1/contact/invalid.json',
        message: 'It must give a value, and it gives response_invalid.',
      },
      {
        path: 'fixtures/v1/contact/late.json',
        message:
          'It must give rate_limited (retryable true, after 3000 ms), and it gives rate_limited (retryable true, after 2000 ms).',
      },
      {
        path: 'fixtures/v1/contact/wrong-code.json',
        message:
          'It must give conflict (retryable false), and it gives not_found (retryable false).',
      },
      { path: 'fixtures/v9', message: 'No adapter has this id.' },
      {
        path: 'fixtures/v1/account',
        message: 'No `get` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/contact',
        message: 'No `update` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/item',
        message: 'No `list` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/item',
        message: 'No `get` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/invoice',
        message: 'No `list` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/invoice',
        message: 'No `get` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/invoice',
        message: 'No `create` fixture has a success answer.',
      },
      {
        path: 'fixtures/v1/account',
        message:
          'No `list` fixture has a page with a next cursor, which check 3 needs.',
      },
      {
        path: 'fixtures/v1/contact/alone.json',
        message:
          'Check 3 needs a list fixture of the same object whose page has no next cursor.',
      },
      {
        path: 'fixtures/v1/contact/misspelt.json',
        message:
          'No request it sends has the body in `request`. It sends: {"name":"Ada","is_customer":true,"is_vendor":false,"addresses":[]}.',
      },
      {
        path: 'fixtures/v1/contact/unrecorded.json',
        message:
          'Check 4 needs `request` in a write fixture with a success answer.',
      },
      {
        path: 'fixtures/v1/invoice/voided.json',
        message:
          'No request it sends has the body in `request`. It sends: no body.',
      },
      {
        path: 'fixtures/v1/account/flat.json',
        message:
          'After a 401 it must refresh once and send the request one more time. It refreshes 1 times and sends the request 1 times in all.',
      },
      {
        path: 'fixtures/v1/contact',
        message:
          'No fixture fills these fields, which the table declares readable: createdAt, updatedAt, companyName, firstName, lastName, email, phone, website, taxNumber, currency, addresses.kind, addresses.line1, addresses.line2, addresses.line3, addresses.city, addresses.region, addresses.postalCode, addresses.country, addresses.countryCode.',
      },
      {
        path: 'fixtures/v1/contact/numbered.json',
        message:
          'It fills these fields, which the table declares unreadable: accountNumber.',
      },
      {
        path: 'fixtures/v1/invoice',
        message:
          'No fixture fills these fields, which the table declares readable: createdAt, updatedAt, number, exchangeRate, reference, memo, lines.id, lines.description, lines.quantity, lines.unitPrice, lines.discountPercent, lines.taxAmount.',
      },
      {
        path: 'fixtures/v1/contact',
        message:
          'No `create` fixture writes these fields, which the table declares writable: companyName, firstName, lastName, email, phone, website, taxNumber, currency, addresses.kind, addresses.line1, addresses.line2, addresses.line3, addresses.city, addresses.region, addresses.postalCode, addresses.country, addresses.countryCode.',
      },
      {
        path: 'fixtures/v1/contact/late.json',
        message:
          'It must wait 3000 ms before it sends the request again, and it waits 2000, 2000, 2000 ms.',
      },
    ]);
  });

  it('gives an operation that sends more requests than its fixture answers', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(asksFirstReadsTwice) },
      options,
      fixtures: 'test/contract/fixtures/in-turn',
    });
    expect(faults).toContainEqual({
      path: 'fixtures/v1/contact/ada.json',
      message:
        'The operation sends 3 requests, and the fixture has 2 answers. It needs one answer for each request, in order.',
    });
  });

  it('gives an operation that sends fewer requests than its fixture answers', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(named) },
      options,
      fixtures: 'test/contract/fixtures/in-turn',
    });
    expect(faults).toContainEqual({
      path: 'fixtures/v1/contact/ada.json',
      message:
        'The operation sends 1 request, and the fixture has 2 answers. It needs one answer for each request, in order.',
    });
  });

  it('needs the answer of a refresh', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: changed(bare) },
      options,
      fixtures: 'test/contract/fixtures/no-auth',
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/auth/refresh.json',
        message: 'Check 5 needs this fixture.',
      },
    ]);
  });

  it('gives a read that is not sent again after a delay', async () => {
    const faults = await runConnectorContract({
      module: { carelessBooks: changed(careless) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/slow.json',
        message:
          'A read must be sent again after the delay, and it is sent once.',
      },
    ]);
  });

  it('gives a list that does not stop after its last page', async () => {
    const faults = await runConnectorContract({
      module: { stickyBooks: changed(sticky) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/first-page.json',
        message:
          'Over two pages it must give 2 items with 2 requests and stop. It gives 2 items with 2 requests, and ends with internal.',
      },
    ]);
  });

  it('gives a list that does not end when its cursor comes back', async () => {
    const faults = await runConnectorContract({
      module: { forgetfulBooks: changed(forgetful) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/first-page.json',
        message:
          'When the next cursor comes back again, the walk must end with internal, and it ends with no error.',
      },
    ]);
  });

  it('gives a list whose cursor changes on each request though the answer stays the same, after three requests', async () => {
    const faults = await runConnectorContract({
      module: { driftingBooks: changed(drifting) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/first-page.json',
        message:
          'The next cursor changes on every request though the answer stays the same. If it comes from the request, say so with `cursorFromRequest` in the fixture.',
      },
    ]);
  });

  it('gives a field that a write leaves out of its requests', async () => {
    const faults = await runConnectorContract({
      module: { muteBooks: changed(mute) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/created.json',
        message:
          'No request it sends has the body in `request`. It sends: {"name":"Ada","is_customer":true,"is_vendor":false,"company_name":"Ada and Sons","first_name":"Ada","last_name":"Lovelace","phone":"555-0100","tax_number":"TX-1","currency":"EUR","addresses":[{"kind":"billing","line1":"1 Main Street","line2":"Unit 2","line3":"Back door","city":"Cork","region":"Munster","postal_code":"T12","country":"Ireland","country_code":"IE"}]}.',
      },
      {
        path: 'fixtures/v1/contact/created.json',
        message:
          'The requests it sends stay the same when these fields change: email.',
      },
    ]);
  });

  it('takes a field that changes only the address of a request as written', async () => {
    const faults = await runConnectorContract({
      module: { addressedBooks: changed(addressed) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults.map(({ message }) => message.split('.')[0])).toEqual([
      'No request it sends has the body in `request`',
    ]);
  });

  it('gives each case as a fault when connect fails', async () => {
    const faults = await runConnectorContract({
      module: { unfitBooks: changed(unfit) },
      options,
      fixtures: 'test/contract/fixtures/broken',
    });
    expect(faults).toContainEqual({
      path: 'fixtures/v1/contact/wrong-code.json',
      message: 'connect gives response_invalid.',
    });
  });

  it('gives each case as a fault when connect fails, though a company fixture maps', async () => {
    const faults = await runConnectorContract({
      module: { unfitBooks: changed(unfit) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toContainEqual({
      path: 'fixtures/v1/contact/created.json',
      message: 'connect gives response_invalid.',
    });
  });

  it('gives a text of the connector in what the handle gives', async () => {
    const faults = await runConnectorContract({
      module: { chattyBooks: changed(chatty) },
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/ada.json',
        message:
          'What it gives holds these texts of the connector or the vendor: v1.',
      },
    ]);
  });

  it('gives a record that two adapters give with different ids', async () => {
    const full = fullBooks().target;
    const faults = await runConnectorContract({
      module: {
        fullBooks: changed(
          renumbered,
          changed(contactsAndLedger, full.connector),
        ),
      },
      options: full.options,
      fixtures: 'test/contract/fixtures/full-books',
    });
    expect(faults).toEqual([
      {
        path: 'fixtures/v1/contact/archived.json',
        message:
          'It gives these ids: 8. The same fixture of adapter v2 gives these: 7.',
      },
      {
        path: 'fixtures/v1/contact/renamed.json',
        message:
          'It gives these ids: 8. The same fixture of adapter v2 gives these: 7.',
      },
    ]);
  });

  it('stops at a package with no connector', async () => {
    const faults = await runConnectorContract({
      module: {},
      options,
      fixtures: FIXTURES,
    });
    expect(faults).toEqual([
      { path: 'module', message: 'The package exports no connector.' },
    ]);
  });

  it('runs no case when configure refuses the options', async () => {
    const faults = await runConnectorContract({
      module: { smallBooks: connector },
      options: {},
      fixtures: FIXTURES,
    });
    expect(faults.map(({ path }) => path)).not.toContain(
      'fixtures/v1/contact/ada.json',
    );
    expect(faults.length).toBeGreaterThan(0);
  });
});
