export const API_BASE = "/api/v1";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** Called when a non-auth request returns 401 (the session expired mid-use). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: "include",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      // A proxy or gateway can answer with an HTML page; keep the status.
      if (response.ok) throw new ApiError(response.status, "Invalid response");
    }
  }
  if (response.status === 401 && !path.startsWith("/auth/")) {
    unauthorizedHandler?.();
  }
  if (!response.ok) {
    const message =
      (data as { message?: string | string[] } | null)?.message ??
      response.statusText;
    throw new ApiError(
      response.status,
      Array.isArray(message) ? message.join(", ") : message,
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) =>
    request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
