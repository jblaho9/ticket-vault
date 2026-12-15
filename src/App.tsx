import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { HashRouter, NavLink, Route, Routes, Link } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { createBackend, supabase } from './lib/backend'
import { StoreProvider, useStore, errText } from './store'
import Dashboard from './pages/Dashboard'
import InventoryPage from './pages/Inventory'
import PullsPage from './pages/Pulls'
import FinancePage from './pages/Finance'
import EventsPage from './pages/Events'
import ContactsPage from './pages/Contacts'
import StatsPage from './pages/Stats'
import SettingsPage from './pages/Settings'

const NAV = [
  { to: '/', label: 'Prehľad', icon: '◧', main: true },
  { to: '/vstupenky', label: 'Vstupenky', icon: '🎟', main: true },
  { to: '/pully', label: 'Pully', icon: '⇄', main: true },
  { to: '/podujatia', label: 'Kalendár', icon: '▦', main: true },
  { to: '/financie', label: 'Financie', icon: '€' },
  { to: '/kontakty', label: 'Kontakty', icon: '👥' },
  { to: '/statistiky', label: 'Štatistiky', icon: '📊' },
  { to: '/nastavenia', label: 'Nastavenia', icon: '⚙' },
]

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const backend = useMemo(() => createBackend(session), [userId])

  if (!ready) return <div className="center muted">Načítavam…</div>
  if (supabase && !session) return <Login />

  return (
    <StoreProvider key={userId ?? 'local'} backend={backend}>
      <HashRouter>
        <Shell email={session?.user.email ?? null} />
      </HashRouter>
    </StoreProvider>
  )
}

function Shell({ email }: { email: string | null }) {
  const { loading, error, reload, backend } = useStore()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark" aria-hidden />Ticket Manager</div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className="nav-item">
              <span className="nav-icon">{n.icon}</span>{n.label}
            </NavLink>
          ))}
        </nav>
        {backend.mode === 'local' && <div className="demo-flag">Demo režim – dáta len v tomto prehliadači</div>}
      </aside>
      <main className="content">
        {error && (
          <div className="error">
            Chyba pri načítaní dát: {error} <button className="btn small" onClick={reload}>Skúsiť znova</button>
          </div>
        )}
        {loading ? <div className="center muted">Načítavam dáta…</div> : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/vstupenky" element={<InventoryPage />} />
            <Route path="/pully" element={<PullsPage />} />
            <Route path="/financie" element={<FinancePage />} />
            <Route path="/podujatia" element={<EventsPage />} />
            <Route path="/kontakty" element={<ContactsPage />} />
            <Route path="/statistiky" element={<StatsPage />} />
            <Route path="/nastavenia" element={<SettingsPage email={email} />} />
            <Route path="/viac" element={<MorePage />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
        )}
      </main>
      <nav className="bottom-nav">
        {NAV.filter((n) => n.main).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className="bottom-item">
            <span className="nav-icon">{n.icon}</span><span>{n.label}</span>
          </NavLink>
        ))}
        <NavLink to="/viac" className="bottom-item"><span className="nav-icon">☰</span><span>Viac</span></NavLink>
      </nav>
    </div>
  )
}

function MorePage() {
  return (
    <div className="page">
      <h1>Viac</h1>
      <div className="more-list">
        {NAV.filter((n) => !n.main).map((n) => (
          <Link key={n.to} to={n.to} className="card more-item"><span className="nav-icon">{n.icon}</span>{n.label}</Link>
        ))}
      </div>
    </div>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const { error } = await supabase!.auth.signInWithPassword({ email, password })
    if (error) setErr(error.message === 'Invalid login credentials' ? 'Nesprávny e-mail alebo heslo' : errText(error))
    setBusy(false)
  }

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <h1><span className="brand-mark" aria-hidden />Ticket Manager</h1>
        <label className="field"><span className="field-label">E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field"><span className="field-label">Heslo</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {err && <div className="error">{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Prihlasujem…' : 'Prihlásiť sa'}</button>
      </form>
    </div>
  )
}
