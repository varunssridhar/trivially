"use client";

export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="column">
      <section className="paper" style={{ display: "flex", flexDirection: "column", gap: 14, padding: 20 }}>
        <h1 style={{ fontSize: 24 }}>Something spilled</h1>
        <p>The host lost their notes for a moment. Your answers so far are safe.</p>
        <button type="button" className="button" onClick={reset}>
          Try again
        </button>
      </section>
    </main>
  );
}
