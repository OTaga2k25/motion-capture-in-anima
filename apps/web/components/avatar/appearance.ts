export type Background = 'pink' | 'blue' | 'green';
export type Outfit = { top: string | null; bottom: string | null };

// These codes are shared by the room SVG selectors and saved preferences.
export const backgroundCodes: Record<Background, string> = {
  pink: 'g',
  blue: 'b',
  green: 'gs'
};
