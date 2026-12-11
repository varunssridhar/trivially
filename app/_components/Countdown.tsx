"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatCountdown } from "@/web/format";

/** Time left until the next round. The server says how long; the browser counts it down. */
export function Countdown({ ms }: { ms: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const end = Date.now() + ms;
    const timer = setInterval(() => {
      const remaining = end - Date.now();
      setLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        router.refresh();
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [ms, router]);
  return <>{formatCountdown(left)}</>;
}
