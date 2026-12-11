export type GameErrorCode =
  | "invalid_date"
  | "player_not_found"
  | "no_set"
  | "not_today"
  | "round_not_found"
  | "no_such_position"
  | "out_of_order"
  | "not_answered"
  | "not_done"
  | "already_answered";

/** A request the game refuses. Adapters turn the code into their own response. */
export class GameError extends Error {
  constructor(
    readonly code: GameErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GameError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
