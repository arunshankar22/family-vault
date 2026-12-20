/**
 * Emerald & gold brand palette (Dec 2026): Deep Emerald #005B45, Rich Emerald #008F68,
 * Soft Teal #65B8A5, Solar Gold #FFC107, Champagne Gold #FFE8A3, Deep Forest #003D2B.
 * Gold is only used as a fill, border or icon, never as text (too little contrast on white).
 * Hero cards (vault progress) are solid Deep Emerald with a Solar Gold bar in both modes;
 * gold pills are solid Solar Gold with Deep Forest text.
 * Status colours (success, warning, danger) are unchanged.
 * Layout and type scale follow the Family Vault design system:
 * 20 px margins, 8-point spacing, 48 px touch targets, body text never under 16 px in content.
 */
export const palette = {
  light: {
    brandPrimary: '#005B45',
    brandHover: '#008F68',
    onBrandPrimary: '#FFFFFF',
    brandGold: '#FFC107',
    brandGoldSoft: '#FFF4D1',
    onBrandGold: '#003D2B',
    canvas: '#FAFAF8',
    surface: '#FFFFFF',
    surfaceMuted: '#E8F3EF',
    inkPrimary: '#003D2B',
    inkSecondary: '#4F655D',
    hairline: '#D5E6DF',
    heroBg: '#005B45',
    onHero: '#FFFFFF',
    onHeroMuted: '#FFE8A3',
    onGoldStrong: '#003D2B',
    success: '#2E7D4F',
    successSoft: '#E8F5ED',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B42318',
    dangerSoft: '#FEE4E2',
  },
  dark: {
    brandPrimary: '#65B8A5',
    brandHover: '#8BCDBD',
    onBrandPrimary: '#003D2B',
    brandGold: '#FFC107',
    brandGoldSoft: '#3A3410',
    onBrandGold: '#FFE8A3',
    canvas: '#00261B',
    surface: '#003D2B',
    surfaceMuted: '#0B4A37',
    inkPrimary: '#FFFFFF',
    inkSecondary: '#A7C4BA',
    hairline: '#14523F',
    heroBg: '#005B45',
    onHero: '#FFFFFF',
    onHeroMuted: '#FFE8A3',
    onGoldStrong: '#003D2B',
    success: '#5DBB83',
    successSoft: '#163323',
    warning: '#F0A04B',
    warningSoft: '#3A2A12',
    danger: '#F2766B',
    dangerSoft: '#3D1A17',
  },
} as const;

export type Colors = { [K in keyof typeof palette.light]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { card: 12, button: 8, pill: 9999 } as const;

export const fonts = {
  heading: 'Geist_600SemiBold',
  headingMedium: 'Geist_500Medium',
  headingBold: 'Geist_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

/** Type scale from the AdElevate concept screens. */
export const type = {
  display: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 32, letterSpacing: -0.3 },
  title: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 25 },
  section: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 23 },
  rowTitle: { fontFamily: fonts.headingMedium, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyLarge: { fontFamily: fonts.body, fontSize: 17, lineHeight: 25 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  eyebrow: { fontFamily: fonts.heading, fontSize: 13, lineHeight: 18 },
} as const;

export const touch = { min: 48, button: 52 } as const;
