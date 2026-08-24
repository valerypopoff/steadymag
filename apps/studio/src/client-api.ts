export class ApiError extends Error {
  public constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export const api = async <Value,>(path: string, init?: RequestInit): Promise<Value> => {
  const response = await fetch(path, {
    credentials: "include",
    ...init,
    ...(init?.body instanceof FormData
      ? (init.headers ? { headers: init.headers } : {})
      : { headers: { "content-type": "application/json", ...(init?.headers ?? {}) } })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new ApiError(response.status, payload.error ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as Value;
  return response.json() as Promise<Value>;
};

export const messageFor = (error: unknown): string => error instanceof Error ? error.message : "Unexpected client error";
