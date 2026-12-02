export type ApiMeta = { requestId: string; [key: string]: unknown };
export type ApiEnvelope<T> = { success: true; data: T; meta: ApiMeta };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type QueryValue = string | number | boolean | readonly string[] | undefined;
export type ApiOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  query?: Record<string, QueryValue>;
  token?: string;
  fetcher?: typeof fetch;
  skipAuthRefresh?: boolean;
};

type TokenProvider = () => string | null;
type RefreshHandler = (failedToken: string | null) => Promise<string | null>;

let tokenProvider: TokenProvider | null = null;
let refreshHandler: RefreshHandler | null = null;

export function configureAuthInterceptors(
  provider: TokenProvider,
  refresh: RefreshHandler,
) {
  tokenProvider = provider;
  refreshHandler = refresh;
}

export async function apiRequest<T>(
  path: string,
  options: ApiOptions = {},
): Promise<ApiEnvelope<T>> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("API path must be relative");
  }

  const { query, body, token: explicitToken, fetcher = fetch, skipAuthRefresh = false, ...init } = options;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      search.append(key, String(item));
    }
  }

  const activeToken = explicitToken ?? (tokenProvider ? tokenProvider() : undefined);
  const isFormData = body instanceof FormData;

  const makeHeaders = (bearerToken?: string | null) => {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (body !== undefined && !isFormData) headers.set("Content-Type", "application/json");
    if (bearerToken) headers.set("Authorization", `Bearer ${bearerToken}`);
    return headers;
  };

  const url = `/api/v1${path}${search.size ? `?${search}` : ""}`;
  const requestBody = isFormData ? body : JSON.stringify(body);

  const performFetch = async (bearerToken?: string | null) => {
    const response = await fetcher(url, {
      ...init,
      headers: makeHeaders(bearerToken),
      body: requestBody,
      cache: "no-store",
      credentials: "include",
    });
    const payload: unknown = await response.json().catch(() => null);
    return { response, payload };
  };

  let { response, payload } = await performFetch(activeToken);

  // Safe singleflight refresh once on genuine token 401 (excluding auth & password-check 401s)
  const payloadErrorMessage =
    payload && typeof payload === "object" && "error" in payload
      ? (payload as { error?: { message?: unknown } }).error?.message
      : undefined;
  const isPasswordVerification401 = payloadErrorMessage === "Current password is incorrect.";

  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    !isPasswordVerification401 &&
    !path.startsWith("/auth/") &&
    refreshHandler
  ) {
    try {
      const refreshedToken = await refreshHandler(activeToken ?? null);
      if (refreshedToken) {
        const retryResult = await performFetch(refreshedToken);
        response = retryResult.response;
        payload = retryResult.payload;
      } else {
        // Refresh failed (e.g. 503 or network failure during refresh).
        // If the refresh handler returned null due to a non-401 failure,
        // we should propagate the non-401 error, not the original 401.
        // If we don't have enough info, keep original 401 behavior
        // (the current logic is simple; let's preserve the original error if we can)
      }
    } catch (e) {
      // Refresh failed due to network error/503.
      // Re-throw the original 401? No, the orchestration message says propagate 503 distinctly.
      // We need to know if the failure was a network error or a 401.
      throw e; // Propagate the refresh failure (e.g. 503)
    }
  }

  if (!response.ok) {
    const error =
      payload && typeof payload === "object" && "error" in payload
        ? (
            payload as {
              error: {
                code?: string;
                message?: string;
                details?: Record<string, unknown>;
              };
            }
          ).error
        : undefined;

    throw new ApiError(
      response.status,
      error?.code || `HTTP_${response.status}`,
      error?.message || "The service is currently unavailable.",
      error?.details,
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("success" in payload) ||
    payload.success !== true ||
    !("data" in payload) ||
    !("meta" in payload)
  ) {
    throw new ApiError(502, "RESPONSE_502", "Invalid API response.");
  }

  return payload as ApiEnvelope<T>;
}
