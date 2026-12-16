/** One outline icon set (16px, 1.5px stroke, grey by default) for navigation and single affordances. */
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5M5 9v11h14V9',
  activity: 'M4 6h16M4 12h16M4 18h10',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z',
  goal: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-3.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1Z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  jar: 'M8 3h8M9 3v3c-2.5.8-4 2.8-4 5.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5C19 8.8 17.5 6.8 15 6V3',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  plus: 'M12 5v14M5 12h14',
  swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  message: 'M4 4h16v12H8l-4 4z',
  chevron: 'm9 6 6 6-6 6',
  x: 'M6 6l12 12M18 6 6 18',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 1 1 8 0v4',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/**
 * The jar itself, drawn as the product's one signature mark: its fill rises with the jar's balance.
 * `level` is 0..1; a negative balance shows an empty jar with a red base line.
 */
export function JarGlyph({ level, negative = false, size = 28 }: { level: number; negative?: boolean; size?: number }) {
  const l = Math.max(0, Math.min(1, level));
  const bodyTop = 9;
  const bodyBottom = 29;
  const fillTop = bodyBottom - (bodyBottom - bodyTop) * l;
  const id = `jar-clip-${Math.round(l * 1000)}-${negative ? 'n' : 'p'}`;
  return (
    <svg className="jar-glyph" width={size * 0.8} height={size} viewBox="0 0 26 32" aria-hidden>
      <defs>
        <clipPath id={id}>
          <path d="M7 7.5c-2.8 1-4.5 3.4-4.5 6.4V27a2.5 2.5 0 0 0 2.5 2.5h16a2.5 2.5 0 0 0 2.5-2.5V13.9c0-3-1.7-5.4-4.5-6.4" />
        </clipPath>
      </defs>
      <rect x="0" y={fillTop} width="26" height={32 - fillTop} clipPath={`url(#${id})`} className="jar-fill" />
      <path
        d="M8 2.5h10M9 2.5v5c-3 1-5 3.4-5 6.4V27a2.5 2.5 0 0 0 2.5 2.5h13A2.5 2.5 0 0 0 22 27V13.9c0-3-2-5.4-5-6.4v-5"
        fill="none"
        className="jar-outline"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {negative && <path d="M6 29.5h14" className="jar-negative" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}
