import { Platform, type TextStyle } from 'react-native';

type Family = 'display' | 'ui' | 'board' | 'mono';
type Weight = 300 | 400 | 500 | 600;

// Native font files loaded in fonts.native.ts, one family name per weight
// (Android can't pick weights from a single family).
const NATIVE_FAMILIES: Record<Family, Partial<Record<Weight, string>>> = {
  display: { 300: 'Newsreader_300Light', 400: 'Newsreader_400Regular', 500: 'Newsreader_500Medium' },
  ui: { 400: 'HankenGrotesk_400Regular', 500: 'HankenGrotesk_500Medium', 600: 'HankenGrotesk_600SemiBold' },
  board: { 400: 'font42dotSans_400Regular', 600: 'font42dotSans_600SemiBold' },
  mono: { 400: 'FragmentMono_400Regular' },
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

/** The platform font: SF Pro on iOS, as in the Figma widget designs. */
const system: TextStyle = Platform.OS === 'web' ? { fontFamily: 'system-ui, -apple-system, sans-serif' } : {};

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
  /** Day screen date, from Figma (Capstone process book, node 53:70): "Wed **Oct 14**". */
  boardDate: { ...font('board', 400), fontSize: 20, lineHeight: 24 },
  boardDateStrong: { ...font('board', 600), fontSize: 20, lineHeight: 24 },
  /** Widget text, from Figma (58:280, 63:297, 63:299). */
  widgetText: { ...system, fontWeight: '400', fontSize: 13, lineHeight: 16 },
  widgetCaption: { ...system, fontWeight: '400', fontSize: 12, lineHeight: 14 },
  /** The words under each post (and a note post's own), and when it was posted, from Figma (92:162): SF Pro Light. */
  postCaption: { ...system, fontWeight: '300', fontSize: 13, lineHeight: 16 },
  postTime: { ...system, fontWeight: '300', fontSize: 12, lineHeight: 14 },
  /**
   * Sheets, menus and controls on the board, in iOS's own text styles (SF Pro). Use these rather than a fontSize of your own.
   * largeTitle 34 · sheetTitle (Headline) 17 semibold · sheetBody (Body) 17 · subhead 15 · footnote 13 · caption2 11.
   */
  largeTitle: { ...system, fontWeight: '500', fontSize: 34, lineHeight: 41 },
  sheetTitle: { ...system, fontWeight: '600', fontSize: 17, lineHeight: 22 },
  sheetBody: { ...system, fontWeight: '400', fontSize: 17, lineHeight: 22 },
  subhead: { ...system, fontWeight: '400', fontSize: 15, lineHeight: 20 },
  subheadStrong: { ...system, fontWeight: '600', fontSize: 15, lineHeight: 20 },
  footnote: { ...system, fontWeight: '400', fontSize: 13, lineHeight: 18 },
  caption2: { ...system, fontWeight: '500', fontSize: 11, lineHeight: 13 },
  /** The words on a glass button (GlassButton). */
  glassLabel: { ...system, fontWeight: '600', fontSize: 15, lineHeight: 20 },
  /** The new post sheet's caption, from Figma (130:123). */
  composerLabel: { ...system, fontWeight: '400', fontSize: 16, lineHeight: 18, letterSpacing: -0.08 },
  /** The person's name, above the calendar. */
  profileName: { ...font('mono', 400), fontSize: 15, lineHeight: 20, textTransform: 'uppercase', letterSpacing: 1 },
  /** The name of the option in the middle of the add fan. */
  fanLabel: { ...font('mono', 400), fontSize: 13, lineHeight: 16, textTransform: 'uppercase', letterSpacing: 0.5 },
} satisfies Record<string, TextStyle>;
