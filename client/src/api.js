export async function api(path, body) {
  const response = await fetch(`/api${path}`, { credentials: 'include', ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/me' && path !== '/auth/login') window.dispatchEvent(new Event('session-expired'));
    throw Object.assign(new Error(data.error || 'Request failed. Please try again.'), { status: response.status });
  }
  return data;
}
