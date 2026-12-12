/**
 * 3S Tech / AdElevate theme, taken from the Stitch design export
 * (concept_3s_tech_adelevate and concept_3s_tech_adelevate_dark).
 * Layout and type scale follow the Family Vault design system:
 * 20 px margins, 8-point spacing, 48 px touch targets, body text never under 16 px in content.
 */
export const palette = {
  light: {
    brandPrimary: '#006B4F',
    brandHover: '#009B72',
    onBrandPrimary: '#FFFFFF',
    brandGold: '#E8A317',
    brandGoldSoft: '#FDF5E2',
    onBrandGold: '#6E4A00',
    canvas: '#FAFAF8',
    surface: '#FFFFFF',
    surfaceMuted: '#EDF1EF',
    inkPrimary: '#17242D',
    inkSecondary: '#56645F',
    hairline: '#DCE4DE',
    success: '#2E7D4F',
    successSoft: '#E8F5ED',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B42318',
    dangerSoft: '#FEE4E2',
  },
  dark: {
    brandPrimary: '#24A17E',
    brandHover: '#2FB892',
    onBrandPrimary: '#061E17',
    brandGold: '#E8A317',
    brandGoldSoft: '#2A2110',
    onBrandGold: '#F6C65B',
    canvas: '#0D1412',
    surface: '#151F1C',
    surfaceMuted: '#1C2925',
    inkPrimary: '#ECF2EF',
    inkSecondary: '#9BA9A4',
    hairline: '#263530',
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
