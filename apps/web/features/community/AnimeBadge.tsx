import type { Character } from '@/lib/community';

interface AnimeBadgeProps {
  character: Character;
  top?: string | null;
  size?: number;
  title?: string;
}

/** A small round anime face used next to every made-up name (our own drawing). */
export default function AnimeBadge({ character, top, size = 40, title }: AnimeBadgeProps) {
  const girl = character === 'girl';
  const hair = girl ? '#6b3f2a' : '#2b2f4a';
  const shirt = top || (girl ? '#ffffff' : '#3f7bff');
  const ring = girl ? '#ff8fb1' : '#7aa5ff';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title || (girl ? 'Anime girl avatar' : 'Anime boy avatar')}>
      <circle cx="32" cy="32" r="31" fill={girl ? '#ffe3ec' : '#e2ebff'} stroke={ring} strokeWidth="2" />
      <clipPath id={`clip-${character}`}><circle cx="32" cy="32" r="30" /></clipPath>
      <g clipPath={`url(#clip-${character})`}>
        {girl && <path d="M12 30 Q10 56 18 64 L46 64 Q54 56 52 30 Z" fill={hair} />}
        <path d="M14 64 Q16 50 32 49 Q48 50 50 64 Z" fill={shirt} stroke="#00000022" />
        <rect x="28" y="40" width="8" height="10" rx="3" fill="#ffe0cf" />
        <ellipse cx="32" cy="31" rx="13" ry="14" fill="#ffe8da" />
        {girl
          ? <path d="M18 31 Q17 14 32 13 Q47 14 46 31 Q42 22 36 20 Q30 25 20 26 Z" fill={hair} />
          : <path d="M18 30 Q16 12 32 12 Q48 12 46 30 L43 22 L40 26 L37 20 L33 25 L29 19 L26 25 L22 21 Z" fill={hair} />}
        <ellipse cx="26.5" cy="33" rx="2.6" ry="3.4" fill="#3b2418" />
        <ellipse cx="37.5" cy="33" rx="2.6" ry="3.4" fill="#3b2418" />
        <circle cx="27.4" cy="31.8" r="0.9" fill="#fff" />
        <circle cx="38.4" cy="31.8" r="0.9" fill="#fff" />
        <ellipse cx="23.5" cy="37.5" rx="2.2" ry="1.2" fill="#ffb3c6" opacity=".7" />
        <ellipse cx="40.5" cy="37.5" rx="2.2" ry="1.2" fill="#ffb3c6" opacity=".7" />
        <path d="M30 39.5 Q32 41 34 39.5" stroke="#b0566f" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
