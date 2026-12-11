import { gameService } from "@/web/server";
import { homeView } from "@/web/views";
import { Home } from "./_components/Home";
import { cookieJar } from "./cookie-jar";

export default async function HomePage() {
  const jar = await cookieJar();
  return <Home view={await homeView(gameService(), jar, new Date())} />;
}
