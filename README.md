# Identity Console for Keycloak

Product: **Identity Console for Keycloak**. Image: `vibhuvioio/identity-console`.

Docs: [Getting started](docs/getting-started.md) · [Admin guide](docs/admin-guide.md) · [Security](docs/security.md) · [Screenshots](docs/screenshots.md).

A real Next.js App Router account center for a Keycloak realm. It uses OIDC authorization code + PKCE for sign-in,
server-side Keycloak Admin API calls for account operations, encrypted server-side sessions, CSRF protection,
rate limiting, Postgres/Valkey support and a durable audit log.

It is **not** a full Okta replacement: no access-review campaigns, device trust/risk scoring, delegated per-tenant
administration or multi-node failover yet. SCIM Users and access requests are implemented.

## What is implemented

| Area | Behaviour |
|---|---|
| Sign-in | Confidential Keycloak client, authorization code + PKCE, ID-token signature/issuer/audience/nonce checks |
| Session | Opaque HttpOnly cookie; access/refresh/ID tokens encrypted at rest in Postgres (SQLite fallback) |
| Overview | Profile, workspace, app launcher filtered by `resource_access` roles |
| Profile | First name, last name, e-mail; server-side Admin API update |
| Security | Password-reset e-mail, MFA status, TOTP setup e-mail, Keycloak sessions, revoke other sessions |
| Connected apps | Keycloak consents and scopes; revoke consent |
| Activity | Audit events from Postgres/SQLite |
| Admin | Admin-only people matrix, invite, admin promotion, grant/revoke viewer per app, send reset |
| Applications | Catalog, public/confidential OIDC and basic SAML creation, one-time client-secret reveal, role assignment |
| Groups | List groups, create groups, add/remove members; group roles grant app access |
| Access requests | Member requests an app; admin approves/denies; approval grants viewer |
| Access reviews | Snapshot user × app entitlements; keep/revoke; group-aware revoke; close |
| SCIM | SCIM 2.0 Users list/create/patch/disable with bearer token |
| Audit | Read-only `/manage/audit`; actor, target, action, result, IP, user agent, timestamp |
| CSRF | Same-origin check + per-session token for every state-changing form |
| Rate limits | Atomic Valkey/Redis token bucket; in-memory fallback for local development |
| Headers | CSP, frame denial, nosniff, referrer policy, permissions policy, HSTS in production |

## Users and access

The admin flow is invite-first, like a B2B identity product:

1. **Invite a person** on `/manage`. Enter name and e-mail, tick the apps they need. The app creates the Keycloak
   user and sends an e-mail with **Update Password + Verify Email** actions.
2. The person sets a password and verifies the e-mail. Until then the account is enabled but not usable for app
   access in the normal flow.
3. **App access**: each app checkbox grants the `viewer` client role. The app must enforce the same role; the
   Account Center only filters the cards.
4. **Groups**: `/manage/groups` creates groups and adds/removes members. The generated groups
   `rundeck-users`, `jenkins-users`, `grafana-users` and `admins` already carry app roles.
5. **Admin**: an existing admin can tick **Admin** on a person or invite with **Workspace admin**. Public
   self-registration never grants admin.
6. **Self-registration** is opt-in: set `REGISTRATION=true` and `VERIFY_EMAIL=true`. New users become members of
   `DEFAULT_GROUPS` (default `account-users`), not admins. Promote them explicitly.
7. **First owner** (new workspace only): set `FIRST_OWNER_EMAIL=owner@example.com`. After that e-mail is verified
   and signs in, the app grants admin only if the realm has **no admin at all**. A seeded admin or an invited admin
   always wins; public sign-up cannot promote itself over an existing admin.

Email validation is performed by Keycloak, not by the app: the invite/verification link is a signed Keycloak
action token, and `emailVerified` is set only after the user completes the action.

## SCIM 2.0

Set `SCIM_TOKEN` to a long random value and give it to the provisioning client. Leave it empty to disable SCIM.

```bash
curl -H "Authorization: Bearer $SCIM_TOKEN" \
  "http://localhost:3000/api/scim/v2/Users?startIndex=1&count=50"
```

Supported: list with `startIndex`/`count`, `userName`/`emails.value eq` filter, create, get, replace `active`/name/e-mail, and
disable. Groups are not exposed over SCIM yet. A token per workspace should replace the single starter token.

## Requirements

- Node.js 22+ (uses `node:sqlite`; this checkout was built with Node 26)
- A Keycloak realm and a confidential OIDC client
- A Keycloak service account for Admin API calls, with `realm-management`:
  `view-users`, `manage-users`, `view-clients`, `view-realm`
- On Keycloak 26.8.2+: the service client must also have the built-in `kc-admin-api` client scope
  (Admin API audience enforcement). The kit's bootstrap assigns it automatically.

## Keycloak client

Create a confidential client for the app. Replace the URL and secret.

```json
{
  "clientId": "account-center",
  "name": "kcaccount",
  "enabled": true,
  "publicClient": false,
  "standardFlowEnabled": true,
  "implicitFlowEnabled": false,
  "directAccessGrantsEnabled": false,
  "serviceAccountsEnabled": false,
  "clientAuthenticatorType": "client-secret",
  "secret": "CHANGE_ME",
  "redirectUris": [
    "http://localhost:3000/api/auth/callback",
    "http://127.0.0.1:3000/api/auth/callback"
  ],
  "webOrigins": ["http://localhost:3000", "http://127.0.0.1:3000"],
  "attributes": {
    "pkce.code.challenge.method": "S256",
    "post.logout.redirect.uris": "http://localhost:3000/signed-out"
  }
}
```

With `kcadm`:

```bash
kcadm.sh create clients -r <realm> -f client.json
```

The app uses the **issuer** URL in `KEYCLOAK_ISSUER`; the Admin API base is derived from that origin. The
server must be able to reach the issuer from its network.

## Environment

Copy `.env.example` to `.env.local` (never commit it), then fill in:

```ini
APP_URL=http://localhost:3000
KEYCLOAK_ISSUER=http://account.regulsoft.com:8088/realms/regulsoft
KEYCLOAK_CLIENT_ID=account-center
KEYCLOAK_CLIENT_SECRET=...
KEYCLOAK_ADMIN_CLIENT_ID=regulsoft-admin
KEYCLOAK_ADMIN_CLIENT_SECRET=...
SESSION_SECRET=<32+ random bytes, base64url>
WORKSPACE_NAME=Regulsoft ID
RUNDECK_URL=http://rundeck.regulsoft.com:8088
JENKINS_URL=http://jenkins.regulsoft.com:8088
GRAFANA_URL=http://grafana.regulsoft.com:8088
DATABASE_PATH=./data/account-center.db
```

No secret is exposed to the browser. There is no `NEXT_PUBLIC_` admin value.

## Run

```bash
npm install
npm run dev          # http://localhost:3000
# or
npm run build
npm run start -- -p 3000
```

The schema is created on first request. With `DATABASE_URL` it uses Postgres; otherwise it falls back to
`DATABASE_PATH` (SQLite) for local development.

## Test flow

1. Open `http://localhost:3000` and sign in as a realm user.
2. Confirm `/overview` shows only apps with a matching client role.
3. `/profile` updates the name/e-mail through the Admin API.
4. `/security` lists Keycloak sessions; revoke a non-current session.
5. `/apps` lists consents; revoke one.
6. `/activity` shows the audit entries.
7. As an admin, `/manage` lists people, invites users, toggles app/admin access, and sends a reset e-mail.
8. As a non-admin, `/manage` returns **403**.
9. A form POST without the per-session `csrf` token, or with a foreign `Origin`, returns **403**.
10. Repeated reset POSTs return **429**.

For a local realm, Mailpit is often at `http://localhost:8025` or `8027`; the reset e-mail subject is
`Update Your Account`.

### CSRF test

```bash
# 403: missing token
curl -i -X POST http://localhost:3000/api/admin/access \
  -H 'Origin: http://localhost:3000' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'userId=...'

# 403: wrong origin
curl -i -X POST http://localhost:3000/api/admin/access \
  -H 'Origin: http://evil.example' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'csrf=...&userId=...'
```

## Security model

- **OIDC**: authorization code + PKCE S256; state and nonce are held in an encrypted, HttpOnly pending cookie.
- **ID token**: signature via realm JWKS, issuer, audience and nonce are checked. The access token signature and
  issuer are checked before its claims are used for app visibility.
- **Sessions**: opaque random cookie; tokens are AES-256-GCM encrypted in Postgres (or SQLite fallback) with `SESSION_SECRET`.
- **Cookies**: HttpOnly, SameSite=Lax, Secure when the app is HTTPS.
- **CSRF**: every mutation checks both `Origin` and a per-session token in constant time.
- **Admin**: all Admin API calls happen on the server; the browser never receives the service-account secret.
- **Rate limits**: atomic Valkey token bucket when `VALKEY_URL` is set; in-memory fallback. Login 20/min/IP, admin access 30/min/IP+actor, admin reset 5/min/target and 20/min/IP, self-service reset 5/min/user and 10/min/IP.
- **Audit**: admin and security actions are persisted; the audit page is read-only.

### Scale notes

- Set `DATABASE_URL` to Postgres and `VALKEY_URL` to Valkey for multi-instance deployments. The generated kit does both.
- The app still needs an external load balancer and multiple replicas for HA; this repository ships one instance.
- No CSRF token rotation; a token lives for the session.
- No persistent login-failure audit (Keycloak owns failed login attempts).
- Access requests exist; full access-review campaigns, device trust, risk scoring and delegated per-customer admin do not.
- Confidential/SAML creation is basic; advanced SAML signing/attribute mapping is configured in Keycloak.
- MFA setup exists; realm-wide MFA policy editing/enforcement is still a Keycloak authentication-flow task.
- The current Compose runs one app and one Postgres primary; horizontal replicas and failover need a managed Postgres/load balancer.
- The app uses a server-rendered UI; no real-time updates.
- Admin role is realm-wide; this starter does not implement per-tenant admin scoping.

## Data and migrations

`lib/db.ts` contains the idempotent schema (`sessions`, `audit_events`, `applications`, `app_secret_reveals`,
`access_requests`). It runs on the first DB access against Postgres when `DATABASE_URL` is set, otherwise SQLite.
For a production migration workflow, move this SQL into your migration tool and keep the table definitions identical.

## Layout

```
app/                 App Router pages and API route handlers
components/ui/       Hand-written shadcn-style primitives
lib/oidc.ts          OIDC discovery endpoints, PKCE, token checks, logout
lib/session.ts       Encrypted server-side sessions and pending-auth cookie
lib/keycloak-admin.ts Server-only Admin API client
lib/http.ts          Origin + per-session CSRF checks, form helpers
lib/rate-limit.ts    Single-instance fixed-window limiter
lib/audit.ts         Durable audit read/write
lib/db.ts            Postgres/SQLite schema and adapter
data/                Local database (gitignored)
```

## Screenshots

See `screenshots/README.md`. Do not commit screenshots containing real e-mail addresses, tokens or customer data.

## Using it with the generated kit

The generator still ships its server-rendered starter as the default Account Center. To use this app with a
generated kit:

1. Create the confidential `account-center` client in the realm (the JSON above).
2. Point `APP_URL` at the app origin and `KEYCLOAK_ISSUER` at the realm issuer.
3. Run this app on port 3000 behind the same host as Keycloak, or on its own `account.` host.
4. Route `/realms/*`, `/resources/*`, `/admin*` and `/js/*` to Keycloak and everything else to this app.
5. Keep the `regulsoft-admin` service account server-side; never expose its secret.

The generator copies this app into `account-center/`, builds it as a Compose service and routes the account host
to it. The generated `run.sh` starts it with the rest of the kit.

## Validation

Validated against Keycloak **26.8.2** with a generated realm:

- Alice signs in through OIDC PKCE and sees the applications assigned to her.
- `/manage` loads the People matrix through the service account.
- A form POST with no CSRF token returns **403**; a foreign `Origin` returns **403**.
- Granting Bob an application makes the card appear on his next sign-in; revoking it removes it again.
- `/manage` as Bob returns **403**.
- Admin reset writes a Mailpit e-mail (`Update Your Account`).
- Repeated reset requests return **429** after the limit.
- Audit rows survive a server restart.
- `/profile`, `/security`, `/apps` and `/activity` render; profile updates go through the Admin API.

## Remaining product gap

The account layer is real. Postgres and Valkey are supported; complete HA failover, managed Postgres,
SCIM/lifecycle, approvals, device trust, fine-grained delegated admin and a full visual theme editor remain out of
scope.
