"use client";

import { useEffect } from "react";

/**
 * Next restores back and forward from its cache, which can show a question that has since been
 * answered or a home screen from before the round. Every screen here depends on the server's
 * round state, so load it again.
 */
export function FreshOnBack() {
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener("popstate", reload);
    return () => window.removeEventListener("popstate", reload);
  }, []);
  return null;
}
