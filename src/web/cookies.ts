/** The web adapter's cookies. The server issues the player id; the browser only holds it. */
export const PLAYER_COOKIE = "tv_player";
/** Set once the bulb key has opened by itself, so it only does that on a first visit. */
export const BULB_KEY_COOKIE = "tv_key_seen";

/** 400 days, the longest a browser will keep a cookie. Renewed on every Start round. */
export const LONG_LIVED_SECONDS = 400 * 24 * 60 * 60;

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

export interface CookieJar {
  get(name: string): string | undefined;
  set(name: string, value: string, options: CookieOptions): void;
}

export const playerCookieOptions = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
  maxAge: LONG_LIVED_SECONDS,
});
