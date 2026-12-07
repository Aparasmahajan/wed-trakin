/**
 * Design tokens — docs/05-design-system.md
 * Colours come from wedding materials. Flat fills, no gradients.
 */

export const light = {
  paper: '#FBF6EE',
  card: '#FFFFFF',
  ink: '#2B2421',
  inkSoft: '#6B5E57',
  line: '#E9DFD2',
  marigold: '#E8A33D',
  marigoldDeep: '#B97A1C',
  onMarigold: '#2B2421',
  sindoor: '#C0392B',
  mehendi: '#5B7F3A',
  haldi: '#F2C94C',
  rani: '#C2457A',
  peacock: '#1F6F78',
  chandan: '#D9B99B',
  chandanDeep: '#8A6A4C',
  scrim: 'rgba(43,36,33,0.35)',
} as const;

export type Palette = { [K in keyof typeof light]: string };

export const dark: Palette = {
  paper: '#1C1714',
  card: '#26201C',
  ink: '#F3EAE0',
  inkSoft: '#B8A99C',
  line: '#3A312B',
  marigold: '#F0B254',
  marigoldDeep: '#F0B254',
  onMarigold: '#1C1714',
  sindoor: '#E5604F',
  mehendi: '#8DB36A',
  haldi: '#F2C94C',
  rani: '#E07AA4',
  peacock: '#4FA9B3',
  chandan: '#D9B99B',
  chandanDeep: '#D9B99B',
  scrim: 'rgba(0,0,0,0.5)',
};

/** Section tints: name → palette key */
export const SECTION_COLORS = ['marigold', 'haldi', 'mehendi', 'sindoor', 'rani', 'peacock', 'chandan'] as const;
export type SectionColor = (typeof SECTION_COLORS)[number];

export const sideColor = { bride: 'rani', groom: 'peacock', shared: 'chandanDeep' } as const;
export const sideLabel = { bride: 'Bride side', groom: 'Groom side', shared: 'Shared' } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { card: 12, sheet: 16, pill: 999, input: 10 } as const;

export const font = {
  display: 'Fraunces_600SemiBold',
  body: 'Hind_400Regular',
  bodyMedium: 'Hind_500Medium',
  bodyBold: 'Hind_600SemiBold',
} as const;

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  petals: 900,
  odometer: 400,
  spring: { stiffness: 300, damping: 24 },
  easing: [0.2, 0.8, 0.2, 1] as const,
} as const;

/** Tint background for chips / tiles: colour at ~12% */
export function tint(hex: string, alpha = 0.12): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
