import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Bungee, Caveat_Brush } from "next/font/google";
import type { ReactNode } from "react";
import { FreshOnBack } from "./_components/FreshOnBack";
import "./globals.css";

const sign = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-sign" });
const chalk = Caveat_Brush({ weight: "400", subsets: ["latin"], variable: "--font-chalk" });
const body = Atkinson_Hyperlegible({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Trivially",
  description: "A daily trivia game with typed answers.",
};

export const viewport: Viewport = { themeColor: "#15201A" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sign.variable} ${chalk.variable} ${body.variable}`}>
      <body>
        <FreshOnBack />
        {children}
      </body>
    </html>
  );
}
