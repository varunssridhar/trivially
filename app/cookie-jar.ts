import { cookies } from "next/headers";
import type { CookieJar } from "@/web/cookies";

/** The request's cookies, as the web adapter reads and writes them. */
export async function cookieJar(): Promise<CookieJar> {
  const store = await cookies();
  return {
    get: (name) => store.get(name)?.value,
    set: (name, value, options) => void store.set(name, value, options),
  };
}
