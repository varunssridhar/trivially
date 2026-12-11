/** Small drawings from the reference screens. All decorative: their meaning is in the text beside them. */

export const Mark = () => (
  <svg width="28" height="28" viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="50" r="32" fill="var(--bulb)" stroke="var(--shadow-bar)" strokeWidth="6" />
    <rect x="47" y="84" width="26" height="18" rx="4" fill="var(--chalk-quiet)" stroke="var(--shadow-bar)" strokeWidth="6" />
    <circle cx="50" cy="48" r="5" fill="var(--shadow-bar)" />
    <circle cx="70" cy="48" r="5" fill="var(--shadow-bar)" />
    <path d="M50 60 q10 8 20 0" fill="none" stroke="var(--shadow-bar)" strokeWidth="5" strokeLinecap="round" />
  </svg>
);

export const Tally = ({ width = 26 }: { width?: number }) => (
  <svg width={width} height={(width * 18) / 26} viewBox="0 0 26 18" aria-hidden="true">
    <path d="M3 2v14M8 2v14M13 2v14M18 2v14M1 14L22 4" fill="none" stroke="var(--chalk)" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const Line = ({ d, size, width = 2.2 }: { d: string; size: number; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const Back = () => <Line d="M15 18l-6-6 6-6" size={22} />;
export const Chevron = () => <Line d="M9 18l6-6-6-6" size={18} width={2.5} />;
export const Check = () => <Line d="M20 6L9 17l-5-5" size={14} width={3.5} />;

export const Phone = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--bulb)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6" y="2" width="12" height="20" rx="2" />
    <path d="M11 18h2" />
  </svg>
);
