/** The one game service of the running server. Server code only. */
import { createDb } from "@/db";
import { createGameService, type GameService } from "@/game";
import { createCappedGrade } from "@/limits";

// Kept on globalThis so a hot reload in development doesn't open a new connection pool each time.
const held = globalThis as typeof globalThis & { triviallyGame?: GameService };

export function gameService(): GameService {
  if (!held.triviallyGame) {
    const { db } = createDb();
    // The grader's LLM step runs behind the global daily cap (LLM_DAILY_CAP).
    held.triviallyGame = createGameService({ db, grade: createCappedGrade({ db }) });
  }
  return held.triviallyGame;
}
