const KEY = "renote.returnTo";

export function rememberReturnTo(path: string) {
  if (!isSafeReturn(path)) return;
  sessionStorage.setItem(KEY, path);
}

export function consumeReturnTo(fallback = "/app") {
  const value = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return value && isSafeReturn(value) ? value : fallback;
}

export function isSafeReturn(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin;
  } catch {
    return false;
  }
}
