// Client helper for JSON actions. Throws an Error whose message is already translated by the server.
export class ApiError extends Error {
  constructor(message: string, public code: string, public params: Record<string, string | number> = {}, public issues: { path: string; message: string }[] = []) { super(message); }
}

export async function post<T = unknown>(url: string, body: unknown = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError('Network error. Check your connection and try again.', 'network');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new ApiError(json?.error?.message || 'Something went wrong.', json?.error?.code || 'generic', json?.error?.params, json?.error?.issues);
  return json.data as T;
}

export const adminAct = <T = unknown>(action: string, body: unknown = {}) => post<T>(`/api/admin/${action}`, body);
export const act = <T = unknown>(action: string, body: unknown = {}) => post<T>(`/api/act/${action}`, body);

export function readImageFile(file: File, maxBytes = 300_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) return reject(new Error('image_invalid'));
    if (file.size > maxBytes) return reject(new Error('image_too_large'));
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('image_invalid'));
    r.readAsDataURL(file);
  });
}
