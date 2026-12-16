// Rules that keep students anonymous. The same checks run in the browser and, for the
// live app, in the database (see supabase/migrations), so they cannot be skipped.

export const LIMITS = { post: 500, comment: 300, reason: 200, handleMin: 3, handleMax: 20 } as const;

const HANDLE = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;

/** Why a made-up name cannot be used, or null if it is fine. */
export function handleProblem(handle: string): string | null {
  const h = handle.trim();
  if (h.length < LIMITS.handleMin) return `Use at least ${LIMITS.handleMin} characters.`;
  if (h.length > LIMITS.handleMax) return `Use at most ${LIMITS.handleMax} characters.`;
  if (!HANDLE.test(h)) return 'Start with a letter; use only letters, numbers and _.';
  // a long run of digits looks like a phone or roll number
  if (/\d{5,}/.test(h)) return 'Too many numbers in a row: that could give away a phone or roll number.';
  if (/^(admin|moderator|support|official)/i.test(h)) return 'That name is reserved.';
  return null;
}

/** Contact details in a post or comment would give a student away. */
export function contactProblem(text: string): string | null {
  // emails
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) return "Don't share email addresses here: it would show who you are.";
  // phone numbers: 10 or more digits, allowing spaces, dashes, dots and a + country code
  const digits = text.replace(/(?<=\d)[\s.\-()]+(?=\d)/g, '');
  if (/\+?\d{10,}/.test(digits)) return "Don't share phone numbers here: it would show who you are.";
  // social handles and chat links
  if (/(^|\s)@[A-Za-z0-9_.]{3,}/.test(text) || /\b(instagram\.com|wa\.me|t\.me|snapchat\.com|facebook\.com)\b/i.test(text)) {
    return "Don't share social media accounts or chat links here: they show who you are.";
  }
  return null;
}

export function textProblem(text: string, max: number): string | null {
  const t = text.trim();
  if (!t) return 'Write something first.';
  if (t.length > max) return `Keep it under ${max} characters.`;
  return contactProblem(t);
}

const A = ['Moon', 'Sakura', 'Star', 'Neko', 'Cloud', 'Pixel', 'Mochi', 'Sora', 'Kitsune', 'Tofu', 'Comet', 'Hoshi', 'Yuki', 'Panda', 'Ramen', 'Luna'];
const B = ['Bunny', 'Fox', 'Ninja', 'Dreamer', 'Blossom', 'Wave', 'Spark', 'Cat', 'Knight', 'Rider', 'Bean', 'Star', 'Owl', 'Dragon', 'Bloom', 'Puff'];

/** A random made-up name like "MochiFox42". */
export function suggestHandle(rand: () => number = Math.random): string {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length) % xs.length];
  return pick(A) + pick(B) + String(Math.floor(rand() * 90) + 10);
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
