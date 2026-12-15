import { useCallback, useEffect, useState } from 'react'
import { api, getToken, setToken, setOnAuthLost } from './api'
import Login from './pages/Login.jsx'
import Users from './pages/Users.jsx'
import Providers from './pages/Providers.jsx'

export default function App() {
  const [me, setMe] = useState(null)
  const [checking, setChecking] = useState(!!getToken())
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState('users')

  const logout = useCallback((message = '') => {
    setToken('')
    setMe(null)
    setNotice(message)
  }, [])

  useEffect(() => {
    setOnAuthLost((message) => logout(message || 'Session ended. Please log in again.'))
  }, [logout])

  // Restore an existing session on reload.
  useEffect(() => {
    if (!getToken()) return
    api.me()
      .then(({ user }) => {
        if (user.role !== 'admin') logout('This account is not an admin.')
        else setMe(user)
      })
      .catch(() => logout(''))
      .finally(() => setChecking(false))
  }, [logout])

  const handleLogin = (token, user) => {
    setToken(token)
    setMe(user)
    setNotice('')
  }

  if (checking) return <div className="center muted">Loading…</div>
  if (!me) return <Login onLogin={handleLogin} notice={notice} />

  return (
    <div className="layout">
      <header className="topbar">
        <strong>Interview Practice · Admin</strong>
        <nav>
          <button className={tab === 'users' ? 'tab active' : 'tab'} onClick={() => setTab('users')}>Users</button>
          <button className={tab === 'providers' ? 'tab active' : 'tab'} onClick={() => setTab('providers')}>AI Providers</button>
        </nav>
        <span className="muted small">{me.email}</span>
        <button className="btn ghost" onClick={() => logout('')}>Log out</button>
      </header>
      <main className="page">
        {tab === 'users' ? <Users me={me} /> : <Providers />}
      </main>
    </div>
  )
}
