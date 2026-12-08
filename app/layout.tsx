import type { ReactNode } from "react";

export const metadata = {
  title: "Trivially",
  description: "A daily trivia game with typed answers.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
