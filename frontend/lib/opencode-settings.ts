import {
  isOpenCodeLoopbackUrl,
  translationModel,
  type Connection,
} from './opencode-client';
export type OpenCodeSettings = {
  connection: Connection;
  model: typeof translationModel;
  remember: boolean;
};
const key = 'chikari-opencode-settings';
let current: OpenCodeSettings | undefined;

function resolveOpenCodeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    typeof window !== 'undefined' &&
    window.location?.origin
  ) {
    return `${window.location.origin.replace(/\/+$/, '')}${trimmed}`;
  }
  return trimmed;
}

export function getDefaultOpenCodeUrl(): string {
  const configured = process.env.NEXT_PUBLIC_OPENCODE_URL || '';
  if (configured) {
    return resolveOpenCodeUrl(configured);
  }
  return 'http://127.0.0.1:4096';
}

function valid(value: unknown): value is OpenCodeSettings {
  const saved = value as OpenCodeSettings | null;
  return (
    !!saved &&
    typeof saved.remember === 'boolean' &&
    typeof saved.connection?.url === 'string' &&
    typeof saved.connection?.password === 'string' &&
    typeof saved.model?.id === 'string' &&
    typeof saved.model?.providerID === 'string' &&
    typeof saved.model?.variant === 'string'
  );
}

export function readOpenCodeSettings(): OpenCodeSettings {
  if (current) return current;
  const configuredUrl = process.env.NEXT_PUBLIC_OPENCODE_URL || '';
  const isCloudConfigured =
    !!configuredUrl && !isOpenCodeLoopbackUrl(configuredUrl);
  const onNonLoopbackOrigin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    !isOpenCodeLoopbackUrl(window.location.origin);

  for (const persistent of [false, true]) {
    try {
      const saved: unknown = JSON.parse(
        (persistent ? localStorage : sessionStorage).getItem(key) || 'null',
      );
      if (valid(saved) && saved.remember === persistent) {
        if (
          isCloudConfigured &&
          onNonLoopbackOrigin &&
          isOpenCodeLoopbackUrl(saved.connection.url)
        ) {
          return (current = {
            connection: { url: resolveOpenCodeUrl(configuredUrl), password: '' },
            model: saved.model,
            remember: true,
          });
        }
        const resolvedUrl = resolveOpenCodeUrl(saved.connection.url);
        if (resolvedUrl !== saved.connection.url) {
          return (current = {
            ...saved,
            connection: { ...saved.connection, url: resolvedUrl },
          });
        }
        return (current = saved);
      }
    } catch {}
  }
  return (current = {
    connection: { url: getDefaultOpenCodeUrl(), password: '' },
    model: { ...translationModel },
    remember: true,
  });
}

export function saveOpenCodeSettings(settings: OpenCodeSettings) {
  const destination = settings.remember ? localStorage : sessionStorage;
  const other = settings.remember ? sessionStorage : localStorage;
  destination.setItem(key, JSON.stringify(settings));
  other.removeItem(key);
  current = settings;
  window.dispatchEvent(new Event('opencode-settings-changed'));
}

export function forgetOpenCodeSettings() {
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
  current = undefined;
  window.dispatchEvent(new Event('opencode-settings-changed'));
}

if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      current = undefined;
      window.dispatchEvent(new Event('opencode-settings-changed'));
    }
  });
