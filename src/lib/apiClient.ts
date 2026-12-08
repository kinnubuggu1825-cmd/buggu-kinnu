import { auth } from './firebase';

export class ApiError extends Error {
  status: number;
  code: string;
  requiresPaidKey: boolean;

  constructor(message: string, status = 500, code = 'API_ERROR', requiresPaidKey = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.requiresPaidKey = requiresPaidKey;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError('Please sign in to access studio AI generation.', 401, 'UNAUTHENTICATED');
  }
  const token = await user.getIdToken();

  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed with status ${res.status}`,
      res.status,
      data.code || 'API_ERROR',
      Boolean(data.requiresPaidKey)
    );
  }
  return data as T;
}

export function fileToBase64(file: File): Promise<{ base64Data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve({ base64Data: result, mimeType: file.type || 'application/octet-stream' });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
