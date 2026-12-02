export interface RequestWithClientIp {
  ip?: string;
  socket?: { remoteAddress?: string };
  headers?: Record<string, string | string[] | undefined>;
}

/**
 * Normalize an IP address into a standard canonical form:
 * - Strips IPv4-mapped IPv6 prefix (::ffff:192.168.1.1 -> 192.168.1.1)
 * - Normalizes IPv6 loopback (::1 -> 127.0.0.1)
 * - Lowercases IPv6 representations
 * - Trims whitespace
 */
export function normalizeIpAddress(rawIp: string | undefined | null): string {
  if (!rawIp || typeof rawIp !== 'string') {
    return '127.0.0.1';
  }

  let cleaned = rawIp.trim();

  // Strip IPv4-mapped IPv6 prefix
  if (cleaned.startsWith('::ffff:')) {
    cleaned = cleaned.slice(7);
  }

  // Normalize IPv6 loopback to standard loopback
  if (cleaned === '::1') {
    return '127.0.0.1';
  }

  return cleaned.toLowerCase();
}

/**
 * Safely extract the client IP address from the request.
 *
 * SECURITY:
 * Never parse raw X-Forwarded-For header values directly from req.headers,
 * because untrusted clients can inject arbitrary forged IP addresses into X-Forwarded-For.
 *
 * When Express is configured with `trust proxy` (matching the actual trusted deployment hops,
 * e.g., ALB = 1 hop), Express automatically validates the proxy chain from right to left
 * and populates `req.ip` with the real client IP.
 *
 * When no trusted proxy is configured (e.g. direct connections in local development),
 * `req.ip` reflects the direct TCP connection `req.socket.remoteAddress`.
 */
export function extractClientIp(req: RequestWithClientIp): string {
  // Prefer framework-validated req.ip
  if (req.ip && typeof req.ip === 'string') {
    return normalizeIpAddress(req.ip);
  }

  // Direct socket remote address fallback (ignores client-supplied X-Forwarded-For)
  if (req.socket?.remoteAddress && typeof req.socket.remoteAddress === 'string') {
    return normalizeIpAddress(req.socket.remoteAddress);
  }

  return '127.0.0.1';
}
