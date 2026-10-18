/**
 * A caption is a short line of Fragment Mono on a plain white or black strip.
 * Fragment Mono is monospaced (every glyph is 0.618em wide), so a caption's size
 * follows from its length alone, and the layout can place it without measuring.
 */
export const CAPTION = {
  maxLength: 40,
  fontSize: 13,
  lineHeight: 16,
  /** Fragment Mono's advance width, as a fraction of the font size. */
  advance: 0.618,
  padX: 8,
  padY: 5,
  placeholder: 'Add a caption',
};

/** The caption strip's size for this text (or its placeholder while empty). */
export function captionSize(text: string) {
  // Code points, so an emoji counts once; a little slack for glyphs from fallback fonts.
  const chars = [...(text || CAPTION.placeholder)].length;
  return {
    width: Math.ceil(chars * CAPTION.fontSize * CAPTION.advance + CAPTION.padX * 2 + 2),
    height: CAPTION.lineHeight + CAPTION.padY * 2,
  };
}
