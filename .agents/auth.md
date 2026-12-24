# Optional sign-in packages: transports and storages

Status: a design for the owner's review. Nothing here is built.

A host can do all of this itself with core (`@billfold/server`) alone. These packages do it for a host that does not want
to: the routes of a sign-in, saving the sign-ins, and keeping them alive. Core stays as it is: code only, with no
storage and no routes (`architecture.md` section 3).

## 1. The parts

| Part | Package | What it knows |
|---|---|---|
| Auth | `@billfold/auth` | Core, and the two interfaces below. All the logic and all the security checks. |
| Transport | `@billfold/auth-<framework>` | One web framework and `Handler`. |
| Storage | `@billfold/storage-<database>` | One database and `Store`. |

- A transport and a storage never meet. Neither imports, names or passes anything to the other. Any transport works with
  any storage because each knows only the auth package.
- The auth package knows no framework and no database. A transport and a storage know nothing about accounting, sign-in,
  connectors or tokens.
- Each part can be replaced by the host's own code, which passes the same suite (section 6).
- The first two are Express and Postgres. Others follow when these have proved the interfaces.
- `auth` and every name that starts with `auth-` or `storage-` are never used as a connector id.

```ts
const auth = createAuth({
  baseUrl: 'https://app.example.com/billfold',      // where the routes are, as a browser sees them
  returnUrl: 'https://app.example.com/settings',    // where the user goes after a sign-in
  connectors: { xero: { connector: xero, options } },
  store: postgresStore(pool),
  keys: [{ id: '2026-12', key }],                   // encrypts what is stored; the newest is first
  onSignInEnded: async ({ ownerId, signInId }) => { /* tell the customer */ },
});

app.use('/billfold', expressTransport(auth, { ownerOf: req => req.user?.accountId }));

const books = await auth.connect({ ownerId, signInId, companyId });
```

`options` is the app's registration at the vendor (its client id and secret). It is a value, or a function of the owner
that returns one, for a host whose customers each bring their own registration. Billfold does not store it.

## 2. What the auth package offers the host

| Member | What it does |
|---|---|
| `handle`, `baseUrl` | For a transport (section 3). |
| `signIns(ownerId)` | The owner's sign-ins: id, connector name, companies, `active` or `ended`, and when each ends, if known. |
| `connect({ ownerId, signInId, companyId, ... })` | Core's `connect`, with the credentials and their refresh taken care of. |
| `endSignIn({ ownerId, signInId })` | Revokes the sign-in at the vendor where that is possible, and removes it. |
| `refreshDue()` | Refreshes the sign-ins that need it (section 5). The host runs it on a schedule, for example every hour. |

- The owner is whoever a sign-in belongs to in the host: a user, or an account. The host names the owner; the auth package
  never signs anyone in to the host. Every member that takes a `signInId` takes the `ownerId` too, and gives `not_found`
  when they do not belong together, the same as for an id that does not exist.
- `signInId` names one sign-in and stays the same when the user signs in again to renew it. The host saves it with the
  `companyId` that its user chose. Which company a customer uses is the host's own data, so Billfold does not store it.
- There are no hidden timers and nothing runs in the background.

## 3. The transport interface

```ts
export interface Handler {
  readonly baseUrl: string;
  handle(request: Request, ownerId: () => Promise<string | undefined>): Promise<Response>;
}
```

`Request` and `Response` are the web standard classes, global in every Node.js version we support. A framework that uses
them already needs no package.

The transport must:

1. Build the request's URL from `baseUrl`, the path below the place it is mounted at, and the query as it was sent. It
   never uses the `Host` header or a forwarded header, which a client can set.
2. Pass the method, every header, and the body as the exact bytes that arrived. When something before it has read the
   body and the bytes are gone, it throws an error that says how to mount it. It never rebuilds a body from parsed data,
   because the signature of a webhook would no longer match.
3. Give `ownerId` as a function, and call the host's `ownerOf` only when the auth package calls it. Some requests have no user.
   `undefined` means that nobody is signed in to the host.
4. Send back the status, every header and the body as they are. Two `Set-Cookie` headers stay two headers.
5. Hand an error of `handle` or `ownerOf` to the framework's own error handling.
6. Decide nothing: no routes, no checks, no redirects, no log of a query or a cookie, which hold secrets.

The auth package must:

1. Answer 404 for a path it does not have, and never throw for anything a client can send.
2. Send `Cache-Control: no-store` and `Referrer-Policy: no-referrer` with every answer.
3. Never put a vendor's text in an answer.

### 3.1 Routes

| Route | What it does |
|---|---|
| `POST /sign-in/<name>` | Starts a sign-in. Query: `access` (`read` or `read_write`), and `signInId` to renew one. Answers 303 to the vendor's page, or `{ "url": ... }` when the client accepts JSON. |
| `GET /callback` | Where every vendor sends the user back. Answers 303 to `returnUrl` with `signInId`, or with `error` and one of core's error codes. |
| `POST /webhooks/<name>` | Reserved for M11. |

Ending a sign-in and choosing a company are not routes: the host's own pages call the auth package for them.

### 3.2 The checks of a sign-in

- `POST /sign-in` needs an owner (401 without one) and refuses a request that the browser marks `Sec-Fetch-Site:
  cross-site`, so another site cannot start one.
- `state` is 32 random bytes. The store gets only its SHA-256, so a copy of the database does not let anyone finish a
  sign-in.
- The start sets a cookie with a second random value: `HttpOnly`, `SameSite=Lax`, `Secure` when `baseUrl` is https, with
  the path of `baseUrl`, and named after the sign-in so that two tabs work. The callback needs it. So a callback works
  only in the browser that started it, and the host's own cookie need not reach the callback.
- When the host does say who is signed in at the callback, it must be the owner who started.
- A pending sign-in is taken out of the store before anything else happens, so a callback works once.
- `returnUrl` is fixed by the host, so no request can send a user to another site.

## 4. The storage interface

A store keeps two kinds of rows and compares versions. It never reads `data`.

```ts
export interface StoredPending {
  readonly id: string;
  readonly expiresAt: Instant;
  readonly data: string;
}

export interface StoredSignIn {
  readonly id: string;
  readonly ownerId: string;
  readonly version: number;       // a whole number, one higher with each write
  readonly dueAt?: Instant;       // when refreshDue looks at it; absent: never
  readonly data: string;
}

export interface Store {
  addPending(pending: StoredPending): Promise<void>;
  takePending(id: string): Promise<StoredPending | undefined>;             // gives it and removes it, in one step
  removeExpired(now: Instant): Promise<void>;                              // pending ones with expiresAt before now

  add(signIn: StoredSignIn): Promise<void>;
  get(id: string): Promise<StoredSignIn | undefined>;
  list(ownerId: string): Promise<readonly StoredSignIn[]>;
  listDue(now: Instant, limit: number): Promise<readonly StoredSignIn[]>;  // dueAt at or before now, earliest first
  replace(next: StoredSignIn, version: number): Promise<boolean>;          // only if the row still has this version
  remove(id: string): Promise<void>;                                       // removing what is not there is no error
}
```

A store must:

1. Do `takePending` and `replace` in one step of the database. Of two calls at once with the same id, or the same
   version, exactly one succeeds. A read followed by a write is wrong.
2. Read what was last written. A copy that lags behind (a read replica) is not allowed.
3. Compare ids and owner ids exactly, byte for byte: `a`, `A`, `a ` and an accented `a` are four owners. MySQL compares
   text without regard to case by default (https://dev.mysql.com/doc/refman/8.4/en/case-sensitivity.html), which would
   show one customer the sign-ins of another.
4. Hold an owner id of 1 to 255 characters and `data` of up to 1 MiB, and give both back unchanged.
5. Reject when the database fails. It never answers `undefined`, `false` or an empty list for a failure.
6. Use the database connection that the host gives it. It opens and closes none.
7. Come with its tables as a migration that the host runs. It never changes a schema by itself.

Why it has this shape:

- **No lock to hold.** Core's refresh needs a lock for up to 20 seconds (`architecture.md` section 3.3). A lock held in the
  database would keep a connection and a transaction open while a vendor answers. A conditional write of one row does the
  same work, and each database has one: Postgres checks the `where` again after a wait
  (https://www.postgresql.org/docs/current/transaction-iso.html), and MongoDB documents a filter on the expected value
  (https://www.mongodb.com/docs/manual/core/write-operations-atomicity/). The hard part is then written once, in the
  auth package, and no store can get it wrong.
- **`data` is closed.** What the auth package keeps can change without a new table or a new release of any store. A field is a
  column only when a store has to search by it.
- **A store never sees a secret.** The auth package encrypts credentials, sessions and the PKCE verifier with AES-256-GCM before
  they reach the store. The id of the row and its owner are part of the check, so a value moved to another row does not
  open. `keys` holds the newest key first; older ones still read, and each write uses the newest.

## 5. Refreshing

### 5.1 One server at a time

The auth package gives core an `updateCredentials` built on `replace`:

1. Read the row. When no server has marked it, mark it with a random value of this server (`replace`). When that gives
   `false`, start again.
2. Call `refresh`, then save the new text and take the mark away (`replace`).
3. When another server has marked it, wait and read again. When the same version has stayed for 40 seconds, measured by
   the clock of the server that waits, take it over. Two servers never compare their clocks.

- Core ends a refresh after 20 seconds. When marking the row took longer than 10 seconds, the auth package marks it again before
  it calls the vendor. That leaves 10 seconds to save.
- What cannot be ruled out: a server that stops after the vendor answered and before the new text is saved, or that is
  frozen for longer than the times above. The new refresh token is then lost and the user may have to sign in again. No
  storage can prevent it, because the vendor and the database do not commit together.

Simulated on 2026-12-23 with core's own refresh code and a mock clock, store and vendor. The vendor's refresh tokens worked
once, and 8 servers needed the same sign-in at about the same time. Each case ran 200 times, in a different order:

| Case | Result |
|---|---|
| A store that reads and then writes, with no mark | The sign-in was lost, or a call failed, in all 200 rounds. |
| This design | One vendor call in every round. No call failed. |
| This design, the servers' clocks up to 50 seconds wrong | The same. |
| One server stops for ever, without asking the vendor | Nothing was lost. The others went on after 56 seconds at most. |
| One server stops for ever, after the vendor answered it | The sign-in was lost in 19 rounds: those where the server that stopped was the one that refreshed. Never two vendor calls at once. |

The simulation did not cover a server that is frozen and then goes on, or a real database. The first is a test of the
auth package, the second of the store suite (section 6).

### 5.2 Sign-ins that nobody uses

Access tokens are refreshed when they are used, by core. `refreshDue()` is for the refresh token, which at several vendors
ends when nobody uses it.

- `dueAt` is halfway between now and the end of the refresh token. When the vendor names no end, there is no `dueAt`.
- When a refresh does not move the end, more of them will not help. `dueAt` is then the end itself.
- When a vendor cannot be reached, `dueAt` moves one hour on, so one vendor's failure does not hold up the others.
- When a refresh inside a call gives the same text back, `dueAt` becomes now, and the next run finds out why.
- When only a new sign-in helps, the auth package calls `onSignInEnded` and then marks the sign-in as ended. If it stops between
  the two, the host is told again: at least once, never not at all.
- It also calls `removeExpired`. Several servers can run it at once.

### 5.3 What core adds

Three additions. None changes what exists.

1. `refreshSignIn({ connector, options, updateCredentials })` refreshes a saved sign-in without opening a company.
2. `signInEndsAt(credentials)` says when a saved sign-in ends if nobody uses it, or `undefined`. It reads the text only.
3. `updateCredentials` may return `undefined`: the saved sign-in is gone. The call returns `auth_required`. Today the host
   can only throw, which returns `unavailable`, and that tells a caller to try again.

## 6. The suites

`@billfold/auth/testkit` exports one suite for each interface. A package ships only when it passes, and a host can run
them on code of its own.

- `runStoreSuite({ open })` runs on a real database. It checks each rule of section 4, with many calls at once for rule 1,
  and owners that differ only in case, trailing spaces and accents for rule 3.
- `runTransportSuite({ mount })` mounts a test handler in the real framework and sends requests over a local port. It
  checks each rule of section 3: the path below the mount, a repeated query name, a forged `Host`, a body of bytes that are
  not text, a body that was read before, two cookies, an error, and that `ownerOf` is called only when it is asked for.
- The auth package's own tests use a store in memory and call `handle` directly. The store in memory passes the same suite and
  is exported from the testkit, never from the main entry, so nobody runs it in production by mistake.

## 7. To confirm before code

- Express, Fastify and NestJS: how each keeps the exact bytes of a body. Express names a `verify` option that receives them
  (https://expressjs.com/en/resources/middleware/body-parser), and Fastify a parser for one plugin only
  (https://fastify.dev/docs/latest/Reference/ContentTypeParser/). NestJS was not read: its page failed on 2026-12-23.
- Browsers: whether each keeps a `Secure` cookie from `http://localhost` in development.
