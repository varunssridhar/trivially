import { eq } from "drizzle-orm";
import { schema } from "../db";
import type { GameContext } from "./context";
import { isUuid } from "./errors";

/**
 * The player for an anonymous id from the web adapter's cookie. An unknown or malformed
 * id gets a new player with a fresh id, which the adapter stores in the cookie: the server
 * issues the ids, so a client can't choose one.
 */
export async function getOrCreatePlayer(
  ctx: GameContext,
  anonymousId?: string | null,
): Promise<{ playerId: string; created: boolean }> {
  if (isUuid(anonymousId)) {
    const [found] = await ctx.db
      .select({ id: schema.players.id })
      .from(schema.players)
      .where(eq(schema.players.id, anonymousId));
    if (found) return { playerId: found.id, created: false };
  }
  const [row] = await ctx.db.insert(schema.players).values({}).returning({ id: schema.players.id });
  return { playerId: row!.id, created: true };
}
