export interface CookieFileSummary {
  valid: boolean;
  total: number;
  youtube: number;
  expired: number;
  hasLoginCookie: boolean;
  problem: string | null;
}

// Cookies YouTube sets only for a signed-in session.
const LOGIN_COOKIES = new Set([
  "SID",
  "__Secure-1PSID",
  "__Secure-3PSID",
  "LOGIN_INFO",
  "SAPISID",
]);

/** Lightweight client-side check of a Netscape cookies.txt file. */
export function analyzeCookies(text: string): CookieFileSummary {
  const now = Date.now() / 1000;
  let total = 0;
  let youtube = 0;
  let expired = 0;
  let hasLoginCookie = false;

  for (const rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (line.startsWith("#")) continue;

    const parts = line.split("\t");
    if (parts.length < 7) continue;
    total += 1;

    const [domain, , , , expiresRaw, name] = parts;
    const isYouTube = /(^|\.)youtube\.com$/i.test(domain.replace(/^\./, ""));
    if (isYouTube) {
      youtube += 1;
      if (LOGIN_COOKIES.has(name)) hasLoginCookie = true;
    }
    const expires = Number(expiresRaw);
    if (expires > 0 && expires < now) expired += 1;
  }

  let problem: string | null = null;
  if (total === 0) {
    problem =
      "This doesn't look like a Netscape cookies.txt file (tab-separated lines). Export it with a \"cookies.txt\" browser extension.";
  } else if (youtube === 0) {
    problem = "No youtube.com cookies found. Export while on youtube.com.";
  } else if (!hasLoginCookie) {
    problem =
      "No YouTube sign-in cookies found. Sign in to YouTube before exporting.";
  }

  return {
    valid: total > 0,
    total,
    youtube,
    expired,
    hasLoginCookie,
    problem,
  };
}
