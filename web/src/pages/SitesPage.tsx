import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCreateKey, useKeys, useRemoveKey, useRevokeKey } from '../api/hooks'
import type { ApiKey, CreatedKey } from '../api/types'
import CopyButton from '../components/CopyButton'
import { ago, dateTime, plural } from '../lib/format'

export default function SitesPage() {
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
        <h1>Sites</h1>
      </div>
      <p className="page-intro">
        A site is an API key of its own. Give each application one, so it can be cut off without touching the others; every server that reports with a site’s
        key is listed under it.
      </p>

      <form className="card site-form" onSubmit={add}>
        <label htmlFor="site-name">Add a site</label>
        <input id="site-name" value={name} maxLength={100} required placeholder="Its name, for example Feedhouse" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button primary" disabled={create.isPending || !name.trim()}>
          {create.isPending ? 'Adding…' : 'Add site'}
        </button>
        {create.isError && (
          <p className="form-error" role="alert">
            {create.error.message}
          </p>
        )}
      </form>

      {made && <NewKey made={made} onDone={() => setMade(undefined)} />}

      {keys.isPending ? (
        <p className="page-note">Loading…</p>
      ) : keys.isError ? (
        <p className="page-note" role="alert">
          Can’t load the sites: {keys.error.message}
        </p>
      ) : (
        <>
          {keys.data.keys.length === 0 ? (
            <p className="empty">No sites yet. Servers can still report with a key from MONITOR_API_KEYS.</p>
          ) : (
            <div className="card table-card">
              <table className="server-table site-table">
                <thead>
                  <tr>
                    <th scope="col">Site</th>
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
                    <SiteRow key={key.id} site={key} now={keys.data.now} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted site-environment">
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
  const settings = JSON.stringify({ modules: { bxMonitor: { settings: { collectorUrl: window.location.origin, apiKey: made.secret } } } }, null, 2)
  return (
    <section className="card toned tone-online new-key" aria-label={`The key for ${made.key.name}`}>
      <h2>The key for {made.key.name}</h2>
      <p>Copy it now: it is shown only this once. If it is lost, revoke it and add the site again.</p>
      <p className="new-key-secret">
        <code>{made.secret}</code>
        <CopyButton text={made.secret} label="Copy key" />
      </p>
      <p>
        In that application’s <code>boxlang.json</code>, for the <code>bx-monitor</code> module:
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

function SiteRow({ site, now }: { site: ApiKey; now: number }) {
  const revoke = useRevokeKey()
  const remove = useRemoveKey()
  const [asking, setAsking] = useState(false)
  const revoked = site.revokedAt !== undefined
  return (
    <tr className={revoked ? 'site-revoked' : undefined}>
      <th scope="row">
        <span className={`pill pill-${revoked ? 'stopped' : 'online'} site-pill`}>
          <span className="pill-dot" aria-hidden="true" />
          {revoked ? 'revoked' : 'active'}
        </span>
        {site.name}
      </th>
      <td>
        <code>{site.prefix}…</code>
      </td>
      <td className="site-servers">{site.servers.length === 0 ? <span className="muted">none yet</span> : <ServerLinks servers={site.servers} />}</td>
      <td>
        {revoked ? (
          <span className="muted">revoked {ago(now - site.revokedAt!)}</span>
        ) : site.lastUsedAt === undefined ? (
          <span className="muted">never</span>
        ) : (
          ago(now - site.lastUsedAt)
        )}
      </td>
      <td title={dateTime(site.createdAt)}>{ago(now - site.createdAt)}</td>
      <td className="site-actions">
        {revoked ? (
          <button type="button" className="button quiet" disabled={remove.isPending} onClick={() => remove.mutate(site.id)}>
            {remove.isPending ? 'Removing…' : 'Remove'}
          </button>
        ) : asking ? (
          <>
            <button
              type="button"
              className="button destructive"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(site.id, { onSettled: () => setAsking(false) })}
            >
              {revoke.isPending ? 'Revoking…' : site.servers.length ? `Revoke, cutting off ${plural(site.servers.length, 'server')}` : 'Revoke the key'}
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
        {(revoke.isError || remove.isError) && (
          <span className="form-error" role="alert">
            {(revoke.error ?? remove.error)?.message}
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
