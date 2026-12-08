import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { logout, setUnauthorizedHandler } from './api/client'
import { sessionKey, useServers, useSession } from './api/hooks'
import { useLiveUpdates } from './api/live'
import Freshness from './components/Freshness'
import { useTabStatus } from './lib/tabStatus'
import { useTheme } from './lib/theme'
import type { Session } from './api/types'
import ErrorsPage from './pages/ErrorsPage'
import LoginPage from './pages/LoginPage'
import ServerDetailPage from './pages/ServerDetailPage'
import ServersPage from './pages/ServersPage'
import KeysPage from './pages/KeysPage'

export default function App() {
  const queryClient = useQueryClient()
  const session = useSession()
  const [theme, nextTheme] = useTheme()
  useLiveUpdates(session.data?.authenticated === true)

  useEffect(() => {
    // a 401 from anywhere: the session ended, so show the login screen
    setUnauthorizedHandler(() => {
      queryClient.setQueryData<Session>(sessionKey, (current) => (current ? { ...current, authenticated: false, user: undefined } : current))
    })
  }, [queryClient])

  if (session.isPending) {
    return <p className="page-note">Loading…</p>
  }
  if (session.isError) {
    return (
      <p className="page-note" role="alert">
        Can’t reach the collector: {session.error.message}
      </p>
    )
  }
  if (!session.data.authenticated) {
    return <LoginPage onLoggedIn={(next) => queryClient.setQueryData(sessionKey, next)} />
  }

  async function signOut() {
    await logout().catch(() => {})
    // the session entry stays: clearing the whole cache takes it from under this component, which then never hears the session ended
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionKey[0] })
    await queryClient.resetQueries({ queryKey: sessionKey })
  }

  return (
    <div className="shell">
      <TabStatus />
      <header className="topbar">
        <span className="brand">
          <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
            <path d="M3 17h6l3-9 6 16 3-7h8" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          bx-monitor
        </span>
        <nav aria-label="Main">
          <NavLink to="/" end>
            Servers
          </NavLink>
          <NavLink to="/errors">Errors</NavLink>
          <NavLink to="/keys">Keys</NavLink>
        </nav>
        <span className="topbar-user">
          <Freshness />
          <button type="button" className="button quiet" onClick={nextTheme} title="Switch between the system’s, light and dark">
            Theme: {theme}
          </button>
          {session.data.user}
          <button type="button" className="button quiet" onClick={signOut}>
            Log out
          </button>
        </span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ServersPage />} />
          <Route path="/servers/:id" element={<ServerDetailPage />} />
          <Route path="/errors" element={<ErrorsPage />} />
          <Route path="/keys" element={<KeysPage />} />
          <Route path="/sites" element={<Navigate to="/keys" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function TabStatus() {
  const servers = useServers()
  useTabStatus(servers.data?.servers, servers.isError)
  return null
}
