import { Platform, type TextStyle } from 'react-native';

type Family = 'display' | 'ui';
type Weight = 300 | 400 | 500 | 600;

// Native font files loaded in fonts.native.ts, one family name per weight
// (Android can't pick weights from a single family).
const NATIVE_FAMILIES: Record<Family, Partial<Record<Weight, string>>> = {
  display: { 300: 'Newsreader_300Light', 400: 'Newsreader_400Regular', 500: 'Newsreader_500Medium' },
  ui: { 400: 'HankenGrotesk_400Regular', 500: 'HankenGrotesk_500Medium', 600: 'HankenGrotesk_600SemiBold' },
};

/**
 * Web uses the --font-display / --font-ui variables from tokens.css with a real
 * font-weight (Google Fonts serves variable fonts). Native uses the bundled static files.
 */
export function font(family: Family, weight: Weight): TextStyle {
  if (Platform.OS === 'web') {
    return { fontFamily: `var(--font-${family})`, fontWeight: String(weight) as TextStyle['fontWeight'] };
  }
  return { fontFamily: NATIVE_FAMILIES[family][weight] };
}

/** Type scale from docs/design-system.html. Headings stay light; weight comes from size. */
export const type = {
  display: { ...font('display', 300), fontSize: 56, lineHeight: 59, letterSpacing: -1.4 },
  h1: { ...font('display', 400), fontSize: 36, lineHeight: 40, letterSpacing: -0.54 },
  h2: { ...font('display', 400), fontSize: 26, lineHeight: 31 },
  h3: { ...font('ui', 600), fontSize: 18, lineHeight: 24 },
  body: { ...font('ui', 400), fontSize: 16, lineHeight: 26 },
  /** Journal entries and long-form text: the serif, slightly larger. */
  reading: { ...font('display', 400), fontSize: 19, lineHeight: 31 },
  small: { ...font('ui', 400), fontSize: 13, lineHeight: 20 },
  label: { ...font('ui', 500), fontSize: 14, lineHeight: 20 },
  button: { ...font('ui', 500), fontSize: 15, lineHeight: 20 },
} satisfies Record<string, TextStyle>;
