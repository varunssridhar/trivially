/** The one game service of the running server. Server code only. */
import { createDb } from "@/db";
import { createGameService, type GameService } from "@/game";

// Kept on globalThis so a hot reload in development doesn't open a new connection pool each time.
const held = globalThis as typeof globalThis & { triviallyGame?: GameService };

export function gameService(): GameService {
  return (held.triviallyGame ??= createGameService({ db: createDb().db }));
}
