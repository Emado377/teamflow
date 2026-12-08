export const api = async (path, method = 'GET', body) => {
  const res = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && localStorage.token) { localStorage.removeItem('token'); location.reload(); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
};
