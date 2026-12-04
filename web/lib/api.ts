const configuredApi = process.env.NEXT_PUBLIC_API_URL;
export function getApiBaseUrl() {
  if (typeof window === 'undefined') return configuredApi || 'http://localhost:3002/api';
  if (window.location.protocol === 'https:') {
    if (!configuredApi) return '/api';
    try {
      const endpoint = new URL(configuredApi);
      if (endpoint.protocol === 'http:') return '/api';
      return configuredApi.replace(/\/$/, '');
    } catch {
      return '/api';
    }
  }
  if (configuredApi) {
    const endpoint = new URL(configuredApi);
    if ((endpoint.hostname === 'localhost' || endpoint.hostname === '127.0.0.1')
      && window.location.hostname !== 'localhost'
      && window.location.hostname !== '127.0.0.1') {
      endpoint.hostname = window.location.hostname;
    }
    return endpoint.toString().replace(/\/$/, '');
  }
  return `${window.location.protocol}//${window.location.hostname}:3002/api`;
}
export function getToken() { return typeof window === 'undefined' ? null : sessionStorage.getItem('attendance_token'); }
export function saveToken(token: string) { sessionStorage.setItem('attendance_token', token); }
export function clearToken() { sessionStorage.removeItem('attendance_token'); }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || `Request failed (${response.status})`);
  return data as T;
}
export const initials = (first?: string, last?: string) => `${first?.[0] ?? ''}${last?.[0] ?? ''}`.toUpperCase() || '—';
export const prettyDate = (date?: string) => date ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date)) : '—';
export const prettyTime = (date?: string) => date ? new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date(date)) : '—';
export const money = (amount?: number | string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(amount || 0));
