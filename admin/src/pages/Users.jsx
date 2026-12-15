import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

const EMPTY = { name: '', email: '', password: '', role: 'user' }

export default function Users({ me }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(async () => {
    try {
      const { users } = await api.listUsers()
      setUsers(users)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const replaceUser = (user) => setUsers((list) => list.map((u) => (u.id === user.id ? user : u)))

  const create = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { user } = await api.createUser(form)
      setUsers((list) => [user, ...list])
      setForm(EMPTY)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const run = async (id, action) => {
    setBusyId(id)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const toggleActive = (u) => run(u.id, async () => {
    const { user } = await api.updateUser(u.id, { isActive: !u.isActive })
    replaceUser(user)
  })

  const resetPassword = (u) => {
    const password = window.prompt(`New password for ${u.email} (min 6 characters):`)
    if (!password) return
    run(u.id, async () => {
      const { user } = await api.updateUser(u.id, { password })
      replaceUser(user)
      window.alert('Password changed. The user has been logged out everywhere.')
    })
  }

  const remove = (u) => {
    if (!window.confirm(`Delete ${u.email}? This cannot be undone.`)) return
    run(u.id, async () => {
      await api.deleteUser(u.id)
      setUsers((list) => list.filter((x) => x.id !== u.id))
    })
  }

  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
  })

  return (
    <>
      <section className="card">
        <h2>Add user</h2>
        <form className="row-form" onSubmit={create}>
          <input placeholder="Name" {...field('name')} />
          <input placeholder="Email" type="email" required {...field('email')} />
          <input placeholder="Password (min 6)" type="text" required minLength={6} {...field('password')} />
          <select {...field('role')}>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          <button className="btn primary" disabled={saving}>{saving ? 'Adding…' : 'Add user'}</button>
        </form>
      </section>

      {error && <div className="alert error">{error}</div>}

      <section className="card">
        <h2>Users ({users.length})</h2>
        {loading ? <p className="muted">Loading…</p> : (
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th><th>Last login</th><th /></tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === me.id
                return (
                  <tr key={u.id} className={u.isActive ? '' : 'disabled-row'}>
                    <td>{u.name || <span className="muted">—</span>}</td>
                    <td>{u.email}{isSelf && <span className="badge">you</span>}</td>
                    <td>{u.role}</td>
                    <td>
                      <button
                        className={`switch ${u.isActive ? 'on' : 'off'}`}
                        onClick={() => toggleActive(u)}
                        disabled={isSelf || busyId === u.id}
                        title={isSelf ? 'You cannot disable yourself' : u.isActive ? 'Click to disable access' : 'Click to enable access'}
                      >
                        {u.isActive ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="small muted">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'never'}</td>
                    <td className="actions">
                      <button className="btn ghost" onClick={() => resetPassword(u)} disabled={busyId === u.id}>Reset password</button>
                      {!isSelf && <button className="btn danger" onClick={() => remove(u)} disabled={busyId === u.id}>Delete</button>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
