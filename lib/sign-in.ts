const LOGIN = "/auth/login";

/** Sent by the server when it could not check the account at all, as opposed to a wrong password. */
export const CHECK_FAILED = "CheckFailed";

/** For someone whose session ended: signs in, then lands on this page again. */
export function signInAgain() {
  // A full page load, so nothing read under the old session stays in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`${LOGIN}?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`);
}

/** Where to go after signing in. Only a page of this app counts, never an address on another site. */
export function pathAfterLogin() {
  const asked = new URLSearchParams(window.location.search).get("callbackUrl");
  if (!asked || !URL.canParse(asked, window.location.origin)) return "/";
  const url = new URL(asked, window.location.origin);
  const path = url.pathname + url.search;
  return url.origin === window.location.origin && !path.startsWith("//") && !path.startsWith("/auth") ? path : "/";
}
