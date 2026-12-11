"use client";

import { useFormStatus } from "react-dom";

export function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="button" disabled={pending}>
      Start round
    </button>
  );
}
