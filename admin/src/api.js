const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const TOKEN_KEY = 'admin_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

// Called when the server says the session is no longer valid.
let onAuthLost = () => {};
export const setOnAuthLost = (fn) => { onAuthLost = fn; };

export const request = async (path, { method = 'GET', body } = {}) => {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`Cannot reach the server at ${API_URL}. Is the backend running?`);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && path !== '/api/auth/login' && data.code !== 'NOT_ADMIN') {
      onAuthLost(data.error);
    }
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data.code;
    throw err;
  }
  return data;
};

export const api = {
  login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/api/auth/me'),

  listUsers: () => request('/api/admin/users'),
  createUser: (user) => request('/api/admin/users', { method: 'POST', body: user }),
  updateUser: (id, changes) => request(`/api/admin/users/${id}`, { method: 'PATCH', body: changes }),
  deleteUser: (id) => request(`/api/admin/users/${id}`, { method: 'DELETE' }),

  listProviders: () => request('/api/admin/providers'),
  updateProvider: (id, changes) => request(`/api/admin/providers/${id}`, { method: 'PUT', body: changes }),
  listModels: (id) => request(`/api/admin/providers/${id}/models`),
};
