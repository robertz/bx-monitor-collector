import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCreateKey, useKeys, useRemoveKey, useRenameKey, useRevokeKey } from '../api/hooks'
import type { ApiKey, CreatedKey } from '../api/types'
import CopyButton from '../components/CopyButton'
import { ago, dateTime, plural } from '../lib/format'

function settingsFor(apiKey: string) {
  return JSON.stringify({ modules: { bxMonitor: { settings: { collectorUrl: window.location.origin, apiKey } } } }, null, 2)
}

export default function KeysPage() {
  const keys = useKeys()
  const create = useCreateKey()
  const [name, setName] = useState('')
  const [made, setMade] = useState<CreatedKey>()

  function add(event: FormEvent) {
    event.preventDefault()
    create.mutate(name, {
      onSuccess: (created) => {
        setMade(created)
        setName('')
      },
    })
  }

  return (
    <>
      <div className="page-head">
        <h1>Keys</h1>
      </div>
      <p className="page-intro">
        A key belongs to whoever holds it. Use yours in every application you run: a new one appears on the Servers page the first time it reports, with nothing
        to set up here. Every server that reports with a key is listed under it, and revoking the key cuts off all of them.
      </p>

      <form className="card key-form" onSubmit={add}>
        <label htmlFor="key-name">Add a key</label>
        <input id="key-name" value={name} maxLength={100} required placeholder="Whose it is, for example Rob" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button primary" disabled={create.isPending || !name.trim()}>
          {create.isPending ? 'Adding…' : 'Add key'}
        </button>
        {create.isError && (
          <p className="form-error" role="alert">
            {create.error.message}
          </p>
        )}
      </form>

      {made && <NewKey made={made} onDone={() => setMade(undefined)} />}

      {keys.isError && (
        <p className="page-note" role="alert">
          Can’t load the keys: {keys.error.message}
        </p>
      )}
      {keys.data === undefined ? (
        keys.isPending && <p className="page-note">Loading…</p>
      ) : (
        <>
          {keys.data.keys.length === 0 ? (
            <p className="empty">No keys yet. Servers can still report with a key from MONITOR_API_KEYS.</p>
          ) : (
            <div className="card table-card">
              <table className="server-table key-table">
                <thead>
                  <tr>
                    <th scope="col">Key holder</th>
                    <th scope="col">Key</th>
                    <th scope="col">Servers</th>
                    <th scope="col">Last used</th>
                    <th scope="col">Added</th>
                    <th scope="col">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {keys.data.keys.map((key) => (
                    <KeyRow key={key.id} apiKey={key} now={keys.data.now} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <SettingsBlock />
          <p className="muted key-environment">
            {plural(keys.data.environment.keys, 'key')} set in MONITOR_API_KEYS
            {keys.data.environment.servers.length === 0 ? (
              ' and no server is using one.'
            ) : (
              <>
                , used by <ServerLinks servers={keys.data.environment.servers} />. Those can only be changed where the collector is configured.
              </>
            )}
          </p>
        </>
      )}
    </>
  )
}

function NewKey({ made, onDone }: { made: CreatedKey; onDone: () => void }) {
  const settings = settingsFor(made.secret)
  return (
    <section className="card toned tone-online new-key" aria-label={`${made.key.name}’s key`}>
      <h2>{made.key.name}’s key</h2>
      <p>Copy it now: it is shown only this once. If it is lost, revoke it and add a new one.</p>
      <p className="new-key-secret">
        <code>{made.secret}</code>
        <CopyButton text={made.secret} label="Copy key" />
      </p>
      <p>
        In each application’s <code>boxlang.json</code>, for the <code>bx-monitor</code> module:
      </p>
      <pre className="trace">{settings}</pre>
      <p className="confirm">
        <CopyButton text={settings} label="Copy settings" />
        <button type="button" className="button" onClick={onDone}>
          I’ve copied it
        </button>
      </p>
    </section>
  )
}

function SettingsBlock() {
  const settings = settingsFor('${env.BX_MONITOR_KEY}')
  return (
    <section className="card key-settings" aria-label="Settings for a new application">
      <h2>Settings for a new application</h2>
      <p>
        In its <code>boxlang.json</code>, with your key in the <code>BX_MONITOR_KEY</code> environment variable:
      </p>
      <pre className="trace">{settings}</pre>
      <p className="confirm">
        <CopyButton text={settings} label="Copy settings" />
      </p>
    </section>
  )
}

function KeyRow({ apiKey, now }: { apiKey: ApiKey; now: number }) {
  const revoke = useRevokeKey()
  const remove = useRemoveKey()
  const rename = useRenameKey()
  const [asking, setAsking] = useState(false)
  // seeded when Rename is clicked and never from props after that: a poll must not reset what is being typed
  const [draft, setDraft] = useState<string>()
  const renameButton = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  const revoked = apiKey.revokedAt !== undefined
  const failure = rename.error ?? revoke.error ?? remove.error

  function stopRenaming() {
    setDraft(undefined)
    rename.reset()
    refocus.current = true
  }

  // after the render that shows the button again: it can't take focus while hidden
  useEffect(() => {
    if (draft === undefined && refocus.current) {
      refocus.current = false
      renameButton.current?.focus()
    }
  }, [draft])

  function save(event: FormEvent) {
    event.preventDefault()
    if (draft === undefined) return
    rename.mutate({ id: apiKey.id, name: draft.trim() }, { onSuccess: stopRenaming })
  }

  function startRenaming() {
    revoke.reset()
    remove.reset()
    setDraft(apiKey.name)
  }

  return (
    <tr className={revoked ? 'key-revoked' : undefined}>
      <th scope="row" aria-label={draft === undefined ? undefined : apiKey.name}>
        <span className={`pill pill-${revoked ? 'stopped' : 'online'} key-pill`}>
          <span className="pill-dot" aria-hidden="true" />
          {revoked ? 'revoked' : 'active'}
        </span>
        {draft === undefined ? (
          apiKey.name
        ) : (
          <form className="key-rename" onSubmit={save}>
            <input
              aria-label={`New name for ${apiKey.name}`}
              value={draft}
              maxLength={100}
              required
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !rename.isPending) stopRenaming()
              }}
            />
            <button type="submit" className="button primary quiet" disabled={rename.isPending || !draft.trim() || draft.trim() === apiKey.name}>
              {rename.isPending ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="button quiet" disabled={rename.isPending} onClick={stopRenaming}>
              Cancel
            </button>
          </form>
        )}
      </th>
      <td>
        <code>{apiKey.prefix}…</code>
      </td>
      <td className="key-servers">{apiKey.servers.length === 0 ? <span className="muted">none yet</span> : <ServerLinks servers={apiKey.servers} />}</td>
      <td>
        {revoked ? (
          <span className="muted">revoked {ago(now - apiKey.revokedAt!)}</span>
        ) : apiKey.lastUsedAt === undefined ? (
          <span className="muted">never</span>
        ) : (
          ago(now - apiKey.lastUsedAt)
        )}
      </td>
      <td title={dateTime(apiKey.createdAt)}>{ago(now - apiKey.createdAt)}</td>
      <td className="key-actions">
        {!asking && (
          <button ref={renameButton} type="button" className="button quiet" hidden={draft !== undefined} onClick={startRenaming}>
            Rename
          </button>
        )}
        {revoked ? (
          <button type="button" className="button quiet" disabled={remove.isPending} onClick={() => remove.mutate(apiKey.id)}>
            {remove.isPending ? 'Removing…' : 'Remove'}
          </button>
        ) : asking ? (
          <>
            <button
              type="button"
              className="button destructive"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(apiKey.id, { onSettled: () => setAsking(false) })}
            >
              {revoke.isPending ? 'Revoking…' : apiKey.servers.length ? `Revoke, cutting off ${plural(apiKey.servers.length, 'server')}` : 'Revoke the key'}
            </button>
            <button type="button" className="button" disabled={revoke.isPending} onClick={() => setAsking(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="button quiet" onClick={() => setAsking(true)}>
            Revoke…
          </button>
        )}
        {failure && (
          <span className="form-error" role="alert">
            {failure.message}
          </span>
        )}
      </td>
    </tr>
  )
}

function ServerLinks({ servers }: { servers: { id: string; name: string }[] }) {
  return (
    <>
      {servers.map((server, index) => (
        <span key={server.id}>
          {index > 0 && ', '}
          <Link to={`/servers/${server.id}`}>{server.name}</Link>
        </span>
      ))}
    </>
  )
}
