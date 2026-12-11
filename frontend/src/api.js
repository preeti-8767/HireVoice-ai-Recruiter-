export const API = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
export async function api(path, options = {}) {
  const headers = { ...options.headers };
  const key = sessionStorage.getItem('hrKey');
  if (key) headers.Authorization = `Bearer ${key}`;
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(API + path, { ...options, headers, body: options.body && !(options.body instanceof FormData) ? JSON.stringify(options.body) : options.body });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || 'Request failed.');
    error.status = response.status; error.data = data;
    throw error;
  }
  return data;
}
