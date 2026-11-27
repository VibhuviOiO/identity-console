# Admin guide

## People & access

![People and app access](screenshots/04-people.png)

An owner/admin can:

- invite a person;
- choose apps;
- grant workspace admin;
- change role: `member`, `admin`, `owner`;
- disable/enable;
- send password reset;
- reset MFA;
- delete the user.

Guards:

- you cannot modify yourself;
- an admin cannot modify an owner/admin;
- the last owner cannot be demoted, disabled or deleted;
- delete removes Keycloak account, workspace membership, sessions and pending access requests;
- every action is audited.

## Applications

![Applications](screenshots/05-applications.png)

Create OIDC or basic SAML clients. OIDC confidential apps get a server-side secret; secret reveal links are one-time and expire.

## Groups

![Groups](screenshots/06-groups.png)

Groups map to Keycloak groups and client roles. They are the preferred way to grant product access.

## MFA policy

![MFA policy](screenshots/09-mfa-policy.png)

Scope:

```text
off
workspace admins
all members
```

Invites carry `CONFIGURE_TOTP` when the invited person is in scope. The required action persists until complete.

## Access reviews

![Access reviews](screenshots/11-access-reviews.png)

Create a campaign, choose reviewer and due date. The snapshot is queued and paginated. Reviewer decisions are `keep` or `revoke`; close requires zero pending.

## Audit

![Audit](screenshots/10-audit.png)

Every admin/security action is recorded with actor, target, action, result, source and timestamp. Retention is configurable; purge is audited.

## Account menu

The avatar in the header opens:

- Manage your account;
- Personal information;
- Security and sign-in;
- Sign out.

No separate “Sign out” button is shown in the header.
