const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getToken() {
  return localStorage.getItem('peoplehub_token');
}

export function setToken(token) {
  if (token) {
    localStorage.setItem('peoplehub_token', token);
  } else {
    localStorage.removeItem('peoplehub_token');
  }
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    const err = new Error('Unable to reach the PeopleHub API server. Make sure the backend is running.');
    err.status = 0;
    throw err;
  }

  if (res.status === 401 && !path.startsWith('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new Event('peoplehub:unauthorized'));
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => null)
    : await res.text().catch(() => '');

  if (!res.ok) {
    let message = '';
    if (data && typeof data === 'object') {
      message = data.error || data.message || '';
    } else if (typeof data === 'string' && data.trim() && !data.trim().startsWith('<')) {
      message = data.trim().slice(0, 200);
    }

    if (!message) {
      if (res.status === 403 && !contentType.includes('application/json')) {
        message = 'Access forbidden (403) — received a non-API response. Check that Vite is proxying /api to the PeopleHub backend (port 5001, not macOS AirPlay on port 5000).';
      } else if (res.status === 502 || res.status === 504) {
        message = `API server unreachable (${res.status}). Verify the backend is running.`;
      } else {
        message = `Request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''})`;
      }
    }

    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' }),
  download: async (path, filename) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Failed to download report.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
