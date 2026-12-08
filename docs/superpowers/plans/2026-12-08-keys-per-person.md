# Keys Per Person Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dashboard-made API key belongs to a person and is reused across their applications; existing keys can be renamed.

**Architecture:** No schema or protocol change. The server gains one store method and one UI route for renaming. The web Sites page becomes a Keys page with new copy, an inline rename and an always-visible settings snippet.

**Tech Stack:** BoxLang + BoxExpress + TestBox (server), React 19 + TanStack Query + react-router 7 + TypeScript (web).

**Spec:** `docs/superpowers/specs/2026-12-08-keys-per-person-design.md`

## Global Constraints

- No migration. `ApiKeys` and `Servers.ApiKeyId` are untouched; no key is re-hashed, re-issued or revoked.
- No change to `docs/PROTOCOL.md`, `/api/v1/*`, or `MONITOR_API_KEYS` handling.
- A key name is trimmed, 1 to 100 characters (`Values::str( body, "name", 100 )`, as create does).
- BoxLang: never name a variable after a scope; no `arguments.` inside closures unless it is the closure's own argument.
- No code comments unless the why is non-obvious.
- Copy speaks of "keys", never "sites".

## Review Focus

1. Rename with no body, or a non-object body: `400`, not a `500`. (Task 1 test)
2. Rename of a revoked key: allowed, `204`, and the key stays revoked. (Task 1 test)
3. Rename to a name another key already has: allowed; names are labels, not identifiers. (Task 1 test)
4. A poll or live update arriving while a name is being edited must not reset the input. (Task 2: the draft lives in row state, seeded only when Rename is clicked; checked by hand in Step 6)
5. A bookmark to `/sites` lands on `/keys`. (Task 2, Step 6)

---

### Task 1: Rename a key on the server

**Files:**
- Modify: `server/services/ApiKeyStore.bx`
- Modify: `server/routes/UiRoutes.bx:212-225`
- Test: `server/tests/specs/ApiKeySpec.bx`

**Interfaces:**
- Produces: `POST /api/ui/keys/:id/rename`, body `{ "name": string }` → `204`; `400` when the trimmed name is empty; `404` for an unknown id.
- Produces: `boolean function rename( required string id, required string name )` on `ApiKeyStore`.

- [ ] **Step 1: Write the failing tests** in `ApiKeySpec.bx`, inside the existing describe (retitle it `"API keys"`, and the second `it` to `"lets an agent in with the key and shows the server under it"`):

```
it( "renames a key without disturbing it", () => {
	var made = ui( "POST", "/keys", { name: "Feedhouse" } ).json()
	ui( "POST", "/keys", { name: "Rob" } )
	TestSupport::ingest( variables.app, "/register", TestSupport::registration(), made.secret )

	expect( ui( "POST", "/keys/#made.key.id#/rename", { name: "  Rob  " } ).statusCode ).toBe( 204 )
	var renamed = ui( "GET", "/keys" ).json().keys.filter( ( k ) => k.id == made.key.id )[ 1 ]
	expect( renamed.name ).toBe( "Rob" )
	expect( renamed.prefix ).toBe( made.key.prefix )
	expect( renamed.servers.map( ( s ) => s.name ) ).toBe( [ "feedhouse-prod" ] )
	expect( TestSupport::ingest( variables.app, "/heartbeat", TestSupport::heartbeat(), made.secret ).statusCode ).toBe( 204 )
} )

it( "renames a revoked key and leaves it revoked", () => {
	var made = ui( "POST", "/keys", { name: "Feedhouse" } ).json()
	ui( "POST", "/keys/#made.key.id#/revoke" )
	expect( ui( "POST", "/keys/#made.key.id#/rename", { name: "Old laptop" } ).statusCode ).toBe( 204 )
	var listed = ui( "GET", "/keys" ).json().keys[ 1 ]
	expect( listed.name ).toBe( "Old laptop" )
	expect( listed ).toHaveKey( "revokedAt" )
} )

it( "wants a name, a known key, a login and a CSRF token to rename", () => {
	var made = ui( "POST", "/keys", { name: "Feedhouse" } ).json()
	var path = "/keys/#made.key.id#/rename"
	expect( ui( "POST", path, { name: "   " } ).statusCode ).toBe( 400 )
	expect( ui( "POST", path ).statusCode ).toBe( 400 )
	expect( ui( "POST", "/keys/nope/rename", { name: "Rob" } ).statusCode ).toBe( 404 )
	expect( variables.app.inject( { method: "POST", url: "/api/ui" & path, body: { name: "Rob" } } ).statusCode ).toBe( 401 )
	expect( variables.app.inject( { method: "POST", url: "/api/ui" & path, cookies: variables.session.cookies, body: { name: "Rob" } } ).statusCode ).toBe( 403 )
	expect( ui( "GET", "/keys" ).json().keys[ 1 ].name ).toBe( "Feedhouse" )
} )
```

- [ ] **Step 2: Run and see them fail**

Run: `cd server && boxlang run-tests.bxs`
Expected: the three new specs fail (`404` where `204`/`400` is expected); everything else passes.

- [ ] **Step 3: Implement `rename( id, name )` in `ApiKeyStore.bx`**, beside `revoke`: one `UPDATE ApiKeys SET Name = ? WHERE Id = ?`, returning whether a row changed. No `reload()`: the live map holds hashes and ids only. Change the class doc comment from "one per site, so a site can be cut off without touching the others" to say a key belongs to whoever holds it and is used by every application they run.

- [ ] **Step 4: Add the route in `UiRoutes.bx`** after `POST /keys`: `POST /keys/:id/rename`. Validate the name exactly as create does, with the message `"A key needs a name"` (change create's message to the same); `ApiError::notFound( "No such key" )` when `rename` returns false; `changes.changed( "keys" )`; `204`. Change the `/keys` route's doc comment from "Sites:" to "Keys:".

- [ ] **Step 5: Run and see them pass**

Run: `cd server && boxlang run-tests.bxs`
Expected: all specs pass.

- [ ] **Step 6: Commit** `server/` with message `Keys: rename one`.

---

### Task 2: The Keys page

**Files:**
- Rename: `web/src/pages/SitesPage.tsx` → `web/src/pages/KeysPage.tsx` (`git mv`)
- Modify: `web/src/App.tsx:15,66,84`
- Modify: `web/src/api/hooks.ts` (after `useRevokeKey`)
- Modify: `web/src/api/types.ts:231`
- Modify: `web/src/index.css:1698-1785,2097`
- Modify: `README.md:82,109,254`

**Interfaces:**
- Consumes: `POST /api/ui/keys/:id/rename` with `{ name }` → `204` (Task 1).
- Produces: `useRenameKey()` — a mutation taking `{ id: string; name: string }`, invalidating `['keys']`.

- [ ] **Step 1: Add `useRenameKey` to `hooks.ts`**, in the shape of `useRevokeKey`.

- [ ] **Step 2: Routing in `App.tsx`**: import `KeysPage`; nav link `<NavLink to="/keys">Keys</NavLink>`; route `/keys` → `<KeysPage />`; route `/sites` → `<Navigate to="/keys" replace />`.

- [ ] **Step 3: Rewrite the page copy in `KeysPage.tsx`** (component `KeysPage`, row component `KeyRow`, prop `apiKey`). Exact copy:

  - Heading: `Keys`
  - Intro: `A key belongs to whoever holds it. Use yours in every application you run: a new one appears on the Servers page the first time it reports, with nothing to set up here. Every server that reports with a key is listed under it, and revoking the key cuts off all of them.`
  - Form label `Add a key`, placeholder `Whose it is, for example Rob`, button `Add key` / `Adding…`
  - Load error: `Can’t load the keys: …`
  - Empty: `No keys yet. Servers can still report with a key from MONITOR_API_KEYS.`
  - First column header: `Key holder`
  - New-key panel: heading `{name}’s key`; `Copy it now: it is shown only this once. If it is lost, revoke it and add a new one.`; `In each application’s boxlang.json, for the bx-monitor module:` (code styling kept)

- [ ] **Step 4: Inline rename in `KeyRow`.** State: `draft: string | undefined`, set to `apiKey.name` when Rename is clicked and never synced from props while defined. While defined, the name cell is a `<form>` holding an input (`maxLength={100}`, `required`, autofocused, `aria-label="Name"`), `Save` (disabled while pending, when the trimmed draft is empty, or equal to the current name) and `Cancel`; Escape cancels. Success clears the draft. A `Rename` quiet button sits in the actions cell before `Revoke…` / `Remove`, and is shown for revoked keys too. Rename errors join the existing error span.

- [ ] **Step 5: Settings block.** Below the table and above the environment line, a `<section className="card key-settings">` with heading `Settings for a new application`, the line `In its boxlang.json, with your key in the BX_MONITOR_KEY environment variable:`, the JSON in `<pre className="trace">` and a `CopyButton` labelled `Copy settings`. The JSON is the same structure `NewKey` builds, with `apiKey: "${env.BX_MONITOR_KEY}"`; extract one `settingsFor( apiKey: string )` helper used by both. Shown whether or not any keys exist.

- [ ] **Step 6: CSS and types.** In `index.css` rename every `site-` class to `key-` (`key-form`, `key-table`, `key-servers`, `key-revoked`, `key-actions`, `key-environment`, `key-pill`), the section comment to `/* Keys */`, and add `.key-settings { margin-top: 1rem; }` plus a flex row for the rename form matching `.key-form`'s gap. Update the class names in `KeysPage.tsx` to match. In `types.ts` the `ApiKey` doc comment becomes `An API key made in the dashboard for one person, and the servers that registered with it.`

Run: `cd web && npm run build && npm run lint && npm run format:check`
Expected: all three succeed; `grep -rn "site-\|Sites\|SitesPage" web/src` finds nothing but the `/sites` redirect.

Then by hand, with `./start.sh`, `npm run dev` and `boxlang scripts/fake-agent.bxs`: `/sites` lands on `/keys`; add a key; rename it and see the name hold through at least one poll while editing; rename a revoked key; copy the settings block.

- [ ] **Step 7: README.**
  - Line 82: `…and one of the keys in MONITOR_API_KEYS` → `…and your key from the dashboard's Keys page (or one of the keys in MONITOR_API_KEYS)`.
  - Line 109: `give your applications keys from the dashboard's Sites page instead` → `make your own key on the dashboard's Keys page and use it in your applications instead`.
  - Line 254 becomes: `- **Keys** gives each person an API key to use in every application they run. Add a key and it is shown once, with the bx-monitor settings to paste; a new application needs nothing more than that key, and appears the first time it reports. The list shows which servers report with each key and when it was last used, and a key can be renamed. Revoking a key cuts all of its servers off at their next heartbeat (they get 401), and a revoked key can then be removed. Keys from MONITOR_API_KEYS keep working beside them and are changed only in the collector's settings.` (keep the backticks the current paragraph uses)

- [ ] **Step 8: Commit** `web/` and `README.md` with message `Keys page: a key per person, used by every application`.
