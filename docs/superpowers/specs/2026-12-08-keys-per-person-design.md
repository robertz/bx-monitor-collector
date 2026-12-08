# Keys per person, not per site

## Why

Adding a new application to the collector means going to the Sites page first and minting a key for it. That is friction for something the ingest API never required: a key already accepts any number of servers. A key should belong to the person who holds it, be pasted into every application they run, and a new application should appear the first time it registers.

## Goals

- A key is named for its holder and is used across all their applications.
- A new application needs no step in the dashboard: paste the key already held, and the server appears.
- Existing per-application keys can be renamed to a person without re-keying any server.

## Non-goals

- Dashboard accounts or logins. The single admin login from `MONITOR_ADMIN_USER` stays.
- A "site" grouping of servers. The Servers page is the list of what registers.
- Any change to the wire protocol, the emitter, or `MONITOR_API_KEYS`.

## Anti-goal

Existing keys must keep working untouched. No migration re-hashes, re-issues or revokes a key.

## Approaches

1. **Relabel only.** Sites page becomes Keys; nothing else. Existing keys keep their application names unless revoked and re-made.
2. **Relabel plus rename (picked).** As 1, with a rename action on each key. Picked because it lets the existing keys become per-person without touching any server.
3. **Relabel plus a derived Sites view**, grouping servers by registered `name`. Dropped: the Servers page already lists them, and grouping by name is guesswork when one application's servers use different names.

## Design

**Server**

- `ApiKeyStore.rename( id, name )`: updates `Name`; false when there is no such key. Revoked keys can be renamed too. No schema change, so no migration.
- `POST /api/ui/keys/:id/rename` with `{ name }`: same validation as create (trimmed, 1 to 100 characters), `404` for an unknown key, `204` on success, announces a `keys` change. Behind the session and CSRF like the other key routes.
- The create error reads "A key needs a name". Comments that say "one per site" are corrected.

**Web**

- The page moves to `/keys`, titled Keys, with the nav link renamed; `/sites` redirects to it. `SitesPage.tsx` becomes `KeysPage.tsx`.
- Intro copy: a key belongs to a person; use it in every application you run; every server that reports with it is listed under it; revoking it cuts off all of them.
- The form reads "Add a key", placeholder "Whose it is, for example Rob".
- Each row gains Rename: the name becomes an input in place, with Save and Cancel.
- The revoke confirmation keeps naming how many servers it cuts off.
- A "Settings for a new application" block stays on the page at all times: the `boxlang.json` snippet with the collector's address and `apiKey` set to `${env.BX_MONITOR_KEY}`, with a copy button. The one-time panel after making a key keeps showing the secret itself.
- CSS class names (`site-*`) are renamed to `key-*` along with the file.

**Docs**

- README: the Sites paragraph becomes Keys, and the `MONITOR_API_KEYS` row and the "Connect a server" step point at the Keys page.

**Tests**

- `ApiKeySpec`: rename changes the name in the list and leaves the key working; rename wants a name, a login and a CSRF token; unknown id is `404`. The describe block and the "under its site" wording are updated.

## My calls, not yours

- Revoked keys can be renamed.
- `/sites` redirects rather than 404s.
- The always-visible snippet uses the `${env.BX_MONITOR_KEY}` placeholder the README already uses.
- CSS classes are renamed rather than left as `site-*`.

## Left to the builder

The exact layout of the inline rename and of the settings block, in the page's existing card and table style.
