import { redirect } from "next/navigation";
import { gameService } from "@/web/server";
import { playView } from "@/web/views";
import { FinalScore } from "../_components/FinalScore";
import { PlayRound } from "../_components/PlayRound";
import { cookieJar } from "../cookie-jar";

export default async function PlayPage() {
  const jar = await cookieJar();
  const view = await playView(gameService(), jar, new Date());
  if (view.kind === "home") redirect("/");
  if (view.kind === "final") return <FinalScore final={view.final} />;
  return (
    <PlayRound
      key={view.roundId}
      roundId={view.roundId}
      total={view.total}
      results={view.results}
      question={view.question}
    />
  );
}
