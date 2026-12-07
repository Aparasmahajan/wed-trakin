import { useColorScheme } from 'react-native';
import { dark, light, tint, type Palette } from '@shaadi/ui-tokens';

export { font, motion, radius, space, sideColor, sideLabel, tint } from '@shaadi/ui-tokens';
export type { Palette };

export function useColors(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Section colour key ('marigold', 'rani'…) → hex, falling back to chandan. */
export function sectionHex(c: Palette, key: string): string {
  return (c as Record<string, string>)[key] ?? c.chandan;
}

export const sectionTint = (c: Palette, key: string) => tint(sectionHex(c, key), 0.14);
