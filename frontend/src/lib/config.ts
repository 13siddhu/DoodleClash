const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';

function deriveSocketUrl(rawApiUrl: string): string {
  try {
    return new URL(rawApiUrl).origin;
  } catch {
    return rawApiUrl.replace(/\/api\/v1\/?$/, '');
  }
}

export const appConfig = {
  apiUrl,
  socketUrl: import.meta.env.VITE_SOCKET_URL || deriveSocketUrl(apiUrl),
  appName: 'Doodle Clash',
  tagline: 'Draw it. Guess it. Win it.',
} as const;
