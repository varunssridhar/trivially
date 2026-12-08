import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";

export const usage = new Map<string, { input: number; output: number }>();

let client: Anthropic | undefined;
function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
  client ??= new Anthropic({ maxRetries: 4 });
  return client;
}

export type Reply<T> = { kind: "ok"; value: T } | { kind: "refused" } | { kind: "invalid" };

/**
 * One structured-output call. Replies are cached under data/cache/<step>/<model>/, keyed on
 * the prompt and input, so a re-run costs nothing and a changed prompt is asked again.
 */
export async function askJson<S extends z.ZodType>(opts: {
  step: string;
  model: string;
  system: string;
  input: string;
  schema: S;
  maxTokens: number;
}): Promise<Reply<z.infer<S>>> {
  const key = createHash("sha1").update(`${opts.system}\0${opts.input}`).digest("hex").slice(0, 20);
  const file = path.resolve("data/cache", opts.step, opts.model, `${key}.json`);
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8")) as Reply<z.infer<S>>;

  const res = await getClient().messages.parse({
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: opts.system,
    output_config: { format: zodOutputFormat(opts.schema), effort: "medium" },
    messages: [{ role: "user", content: opts.input }],
  });
  const total = usage.get(opts.model) ?? { input: 0, output: 0 };
  total.input += res.usage.input_tokens;
  total.output += res.usage.output_tokens;
  usage.set(opts.model, total);

  let reply: Reply<z.infer<S>>;
  if (res.stop_reason === "refusal") reply = { kind: "refused" };
  else if (!res.parsed_output) return { kind: "invalid" }; // not cached: worth asking again
  else reply = { kind: "ok", value: res.parsed_output as z.infer<S> };

  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(reply, null, 2));
  return reply;
}

/** Errors that will fail every request, so a run should stop instead of counting them. */
export function isFatal(err: unknown): boolean {
  return err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError;
}
