import type { ErrorResponse } from '../../shared/api.ts';

/** An answer that was not a success. `message` can be shown to the fan as it is. */
export class ApiError extends Error {
  /** The HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

interface RequestOptions {
  /** Sent as JSON. A request with a body is a POST. */
  body?: unknown;
  method?: 'DELETE';
  token?: string;
}

/** Calls our API and returns the JSON answer, or throws an ApiError. */
export async function callApi<T>(path: string, { body, method, token }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your network and try again.');
  }

  if (response.ok) return (await response.json()) as T;
  // A proxy in front of the server can answer with a page that is not JSON.
  const problem = (await response.json().catch(() => null)) as ErrorResponse | null;
  throw new ApiError(
    response.status,
    problem?.error ?? 'Something went wrong. Try again.',
    problem?.fields,
  );
}

/** The text to show for anything that was thrown. */
export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
}
