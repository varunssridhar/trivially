"use server";

import { redirect } from "next/navigation";
import { appeal, flag, startRound, submit } from "@/web/handlers";
import { gameService } from "@/web/server";
import type { ActionResponse, SubmitResponse } from "@/web/types";
import { cookieJar } from "./cookie-jar";

export async function startRoundAction(): Promise<void> {
  const { ok } = await startRound(gameService(), await cookieJar(), process.env.NODE_ENV === "production");
  redirect(ok ? "/play" : "/");
}

export async function submitAnswerAction(input: { roundId: string; position: number; answer: string }): Promise<SubmitResponse> {
  return submit(gameService(), await cookieJar(), input, new Date());
}

export async function appealAction(input: { roundId: string; position: number }): Promise<ActionResponse> {
  return appeal(gameService(), await cookieJar(), input);
}

export async function flagAction(input: { roundId: string; position: number }): Promise<ActionResponse> {
  return flag(gameService(), await cookieJar(), input);
}
