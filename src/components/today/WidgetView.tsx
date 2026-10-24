import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text as RNText, TextInput, View, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';
import Svg, { Circle, Defs, Mask, Rect } from 'react-native-svg';

import { useTheme } from '@/theme/useTheme';
import { CAPTION } from '@/widgets/caption';
import type { CaptionWidget, NoteWidget, PhotoWidget, SpotifyWidget, StampWidget, Widget } from '@/widgets/types';

import { Icon } from './Icon';

/**
 * Widget faces, from the Figma designs (Capstone process book):
 * note 63:297, song xs 58:280, song medium 63:299, stamp 67:401. Small and large notes have
 * no design yet and reuse the medium note's spacing.
 */

// Note padding from Figma (63:297).
const NOTE_PAD = { left: 20, right: 32, vertical: 32 };

const AUTOSAVE_MS = 600;
// A writing surface, not a form field, so no browser focus outline.
const noOutline: TextStyle = { outlineWidth: 0 };

/**
 * Typing straight into a note or caption. Saves as you type and when the keyboard
 * closes, and reports each keystroke to `onDraft` (a caption grows as you type).
 */
function TypingInput({
  initial,
  onSave,
  onDone,
  onDraft,
  multiline,
  ...input
}: { initial: string; multiline: boolean } & NoteEditing &
  Pick<TextInputProps, 'placeholder' | 'placeholderTextColor' | 'maxLength' | 'style'>) {
  const [text, setText] = useState(initial);
  const latest = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const field = useRef<TextInputInstance>(null);

  // Focus after a beat, so a sheet that's still closing (e.g. the add fan) doesn't take the keyboard with it.
  useEffect(() => {
    const t = setTimeout(() => field.current?.focus(), 350);
    return () => clearTimeout(t);
  }, []);

  function change(next: string) {
    latest.current = next;
    setText(next);
    onDraft?.(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onSave(latest.current), AUTOSAVE_MS);
  }

  function end() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      onSave(latest.current);
    }
    onDone();
  }

  return (
    <TextInput
      ref={field}
      value={text}
      onChangeText={change}
      onBlur={end}
      multiline={multiline}
      scrollEnabled={multiline}
      returnKeyType={multiline ? 'default' : 'done'}
      keyboardAppearance="dark"
      textAlignVertical="top"
      {...input}
    />
  );
}

export type NoteEditing = {
  onSave: (text: string) => void;
  onDone: () => void;
  /** Each keystroke, before it's saved. */
  onDraft?: (text: string) => void;
};

function Note({ widget, height, editing }: { widget: NoteWidget; height: number; editing?: NoteEditing }) {
  const { colors, type } = useTheme();
  const vertical = Math.min(NOTE_PAD.vertical, (height - type.widgetText.lineHeight) / 2);
  const lines = Math.max(1, Math.floor((height - vertical * 2) / type.widgetText.lineHeight));
  // Without its box, the text sits straight on the board, so it's full white to stay readable.
  const color = widget.boxed === false ? colors.onBoard : colors.onBoardMuted;
  return (
    <View
      style={{
        flex: 1,
        paddingLeft: NOTE_PAD.left,
        paddingRight: NOTE_PAD.right,
        paddingVertical: vertical,
      }}
    >
      {editing ? (
        <TypingInput
          initial={widget.text}
          multiline
          placeholder="What stood out today?"
          placeholderTextColor={colors.onBoardMuted}
          style={[type.widgetText, { flex: 1, padding: 0, color: colors.onBoard }, noOutline]}
          {...editing}
        />
      ) : (
        <RNText numberOfLines={lines} style={[type.widgetText, { color }]}>
          {widget.text || 'Tap to write'}
        </RNText>
      )}
    </View>
  );
}

/** A line of text on a white or black strip, square-cornered. */
function Caption({ widget, editing }: { widget: CaptionWidget; editing?: NoteEditing }) {
  const { colors, type } = useTheme();
  const white = widget.tone === 'white';
  const ink = white ? colors.captionBlack : colors.captionWhite;
  const textStyle = [type.caption, { color: ink, padding: 0 }];
  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: CAPTION.padX,
        backgroundColor: white ? colors.captionWhite : colors.captionBlack,
      }}
    >
      {editing ? (
        <TypingInput
          initial={widget.text}
          multiline={false}
          maxLength={CAPTION.maxLength}
          placeholder={CAPTION.placeholder}
          placeholderTextColor={colors.onBoardMuted}
          style={[...textStyle, noOutline]}
          {...editing}
        />
      ) : (
        <RNText numberOfLines={1} style={textStyle}>
          {widget.text || CAPTION.placeholder}
        </RNText>
      )}
    </View>
  );
}

function Photo({ widget }: { widget: PhotoWidget }) {
  const { colors } = useTheme();
  // No photo yet (e.g. a preview).
  if (!widget.jpeg) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Icon ios="photo.on.rectangle" material="photo_library" size={28} color={colors.onBoardMuted} />
      </View>
    );
  }
  return (
    <Image source={{ uri: `data:image/jpeg;base64,${widget.jpeg}` }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
  );
}

// Stamp geometry from Figma (67:401), in its own 84×114 points; it's scaled up to fit the widget.
const STAMP = { width: 84, height: 114, image: 70, imageTop: 8 };
// The perforations: 3pt holes every 10pt, centered on each edge (8 across, 11 down), as in Figma.
const HOLE = 3;
const across = Array.from({ length: 8 }, (_, i) => 7 + i * 10);
const down = Array.from({ length: 11 }, (_, i) => 7 + i * 10);
const HOLES = [
  ...across.flatMap((x) => [
    { x, y: 0 },
    { x, y: STAMP.height },
  ]),
  ...down.flatMap((y) => [
    { x: 0, y },
    { x: STAMP.width, y },
  ]),
];

const stampScale = (width: number, height: number) => Math.min(width / STAMP.width, height / STAMP.height);

/** How far in from the widget's top-left corner the stamp's paper starts, since it's centered in its cell. */
export function stampInset(width: number, height: number) {
  const scale = stampScale(width, height);
  return { x: (width - STAMP.width * scale) / 2, y: (height - STAMP.height * scale) / 2 };
}

function Stamp({ widget, width, height }: { widget: StampWidget; width: number; height: number }) {
  const { colors } = useTheme();
  const scale = stampScale(width, height);
  const mask = `stamp-${widget.id}`;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: STAMP.width * scale, height: STAMP.height * scale }}>
        {/* The paper, with holes punched out of its edges so whatever's underneath shows through. */}
        <Svg width={STAMP.width * scale} height={STAMP.height * scale} viewBox={`0 0 ${STAMP.width} ${STAMP.height}`}>
          <Defs>
            <Mask id={mask}>
              <Rect width={STAMP.width} height={STAMP.height} fill="white" />
              {HOLES.map(({ x, y }, i) => (
                <Circle key={i} cx={x} cy={y} r={HOLE} fill="black" />
              ))}
            </Mask>
          </Defs>
          <Rect width={STAMP.width} height={STAMP.height} fill={colors.stampPaper} mask={`url(#${mask})`} />
        </Svg>
        <View
          style={{
            position: 'absolute',
            top: STAMP.imageTop * scale,
            left: ((STAMP.width - STAMP.image) / 2) * scale,
            width: STAMP.image * scale,
            height: STAMP.image * scale,
            overflow: 'hidden',
            backgroundColor: colors.board,
          }}
        >
          {widget.jpeg ? (
            <Image
              source={{ uri: `data:image/jpeg;base64,${widget.jpeg}` }}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
              transition={150}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Spotify({ widget, height }: { widget: SpotifyWidget; height: number }) {
  const { colors, type } = useTheme();
  const xs = widget.size === 'xs';
  // Square sizes (small, large) are just the album cover. The others put the
  // cover on the left: 48pt on an xs strip, full height on medium. 6pt inset.
  const coverOnly = widget.size === 'small' || widget.size === 'large';
  const art = height - 12;
  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: xs ? 'center' : 'flex-end',
        gap: xs ? 10 : 12,
        padding: 6,
        paddingRight: coverOnly ? 6 : 10,
      }}
    >
      <View
        style={{
          width: art,
          height: art,
          borderRadius: 10,
          overflow: 'hidden',
          backgroundColor: colors.widgetFill,
        }}
      >
        {widget.artworkUrl ? (
          <Image source={{ uri: widget.artworkUrl }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} />
        ) : null}
      </View>
      {coverOnly ? null : (
        <View style={{ flexShrink: 1, gap: 2, paddingBottom: xs ? 0 : 8 }}>
          <RNText numberOfLines={1} style={[type.widgetText, { color: colors.onBoard }]}>
            {widget.title}
          </RNText>
          {widget.artist ? (
            <RNText numberOfLines={1} style={[type.widgetCaption, { color: colors.onBoardMuted }]}>
              {widget.artist}
            </RNText>
          ) : null}
        </View>
      )}
    </View>
  );
}

/** Stickers and unboxed notes sit straight on the board, without the card. */
export const hasCard = (w: Widget) => w.kind !== 'stamp' && w.kind !== 'caption' && !(w.kind === 'note' && w.boxed === false);

/**
 * A widget's face, laid out for the size it's given. Pass `noteEditing` to type
 * into a note or caption in place, `fill` to stretch to the parent instead (for
 * resizing), and `outline` to show where a widget without a card is (while editing).
 */
export function WidgetView({
  widget,
  width,
  height,
  radius,
  noteEditing,
  fill,
  outline,
}: {
  widget: Widget;
  width: number;
  height: number;
  radius: number;
  noteEditing?: NoteEditing;
  fill?: boolean;
  outline?: boolean;
}) {
  const { colors } = useTheme();
  const card = hasCard(widget) ? { backgroundColor: colors.widgetFill } : null;
  const dashed =
    outline && widget.kind === 'note' && !card
      ? { borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: colors.noteOutline }
      : null;
  return (
    <View
      style={[
        fill ? { flex: 1 } : { width, height },
        { borderRadius: radius, overflow: 'hidden', borderCurve: 'continuous' },
        card,
        dashed,
      ]}
    >
      {widget.kind === 'note' ? <Note widget={widget} height={height} editing={noteEditing} /> : null}
      {widget.kind === 'caption' ? <Caption widget={widget} editing={noteEditing} /> : null}
      {widget.kind === 'photo' ? <Photo widget={widget} /> : null}
      {widget.kind === 'stamp' ? <Stamp widget={widget} width={width} height={height} /> : null}
      {widget.kind === 'spotify' ? <Spotify widget={widget} height={height} /> : null}
    </View>
  );
}
