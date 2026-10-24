import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme/useTheme';
import { FREE_HEIGHT, GRID_WIDTH, layout, makeRoom, place, RADIUS, resizeTo, sizeOf, sizeOfWidget, type Rect } from '@/widgets/layout';
import { hasFreeHeight, onGrid, sizesFor, type Widget } from '@/widgets/types';

import { Glass } from './Glass';
import { stampInset, WidgetView, type NoteEditing } from './WidgetView';

const SPRING = { damping: 18, stiffness: 180, mass: 0.9 };
/** Room around each widget for the remove badge, which hangs off the corner. */
const BLEED = 10;
const JIGGLE_DEG = 0.9;

/**
 * The resize handle: a frosted-glass bracket sitting on the bottom-right
 * corner, straddling the widget's rounded edge, with a short leg along each
 * side. Its box is big enough to grab, and since it's anchored to the widget's
 * corner it moves only when the widget does.
 */
const HANDLE_THICKNESS = 11;
const HANDLE_LEG = 5; // the straight run along each edge past the curve
const HANDLE_BOX = 40;
// The box pokes out past the widget's corner by this much, to fit the bracket's outer half.
const HANDLE_OVERHANG = HANDLE_THICKNESS;
// The bracket's centerline runs along the widget's edge.
const HANDLE_RADIUS = RADIUS;

/** The bracket's outline (a stroke with round ends, as a shape), so it can be filled like glass and given a rim. */
function bracketPath() {
  const c = HANDLE_BOX - HANDLE_OVERHANG - RADIUS; // the widget corner's center, in the box
  const half = HANDLE_THICKNESS / 2;
  const outer = HANDLE_RADIUS + half;
  const inner = HANDLE_RADIUS - half;
  const top = c - HANDLE_LEG;
  const left = c - HANDLE_LEG;
  return [
    `M ${c + outer} ${top}`,
    `L ${c + outer} ${c}`,
    `A ${outer} ${outer} 0 0 1 ${c} ${c + outer}`,
    `L ${left} ${c + outer}`,
    `A ${half} ${half} 0 0 1 ${left} ${c + inner}`,
    `L ${c} ${c + inner}`,
    `A ${inner} ${inner} 0 0 0 ${c + inner} ${c}`,
    `L ${c + inner} ${top}`,
    `A ${half} ${half} 0 0 1 ${c + outer} ${top}`,
    'Z',
  ].join(' ');
}
const BRACKET = bracketPath();

/** The smallest and largest a widget can be stretched to. */
function sizeBounds(widget: Widget) {
  const sizes = sizesFor(widget.kind).map(sizeOf);
  const heights = sizes.map((s) => s.height);
  if (hasFreeHeight(widget)) heights.push(FREE_HEIGHT.min, FREE_HEIGHT.max);
  return {
    minWidth: Math.min(...sizes.map((s) => s.width)),
    maxWidth: Math.max(...sizes.map((s) => s.width)),
    minHeight: Math.min(...heights),
    maxHeight: Math.max(...heights),
  };
}

/** Follows the finger within the limits and resists past them, like iOS overscroll. */
function rubberBand(value: number, min: number, max: number) {
  'worklet';
  if (value < min) return min - Math.sqrt(min - value) * 2;
  if (value > max) return max + Math.sqrt(value - max) * 2;
  return value;
}

type ItemProps = {
  widget: Widget;
  rect: Rect;
  editing: boolean;
  /** Set while the keyboard is open on this note: the widget holds still and takes touches as text. */
  noteEditing?: NoteEditing;
  onLongPress: () => void;
  onTap: (w: Widget) => void;
  onMoveStart: () => void;
  onMoveEnd: (id: string, x: number, y: number) => void;
  onRemove: (w: Widget) => void;
  onResizeStart: (id: string) => void;
  onResizeMove: (id: string, width: number, height: number) => void;
  onResizeEnd: () => void;
};

function CanvasItem({
  widget,
  rect,
  editing,
  noteEditing,
  onLongPress,
  onTap,
  onMoveStart,
  onMoveEnd,
  onRemove,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
}: ItemProps) {
  const { colors } = useTheme();
  // Kinds that come in one size (stamps) have no resize handle.
  const resizable = sizesFor(widget.kind).length > 1;
  const floats = !onGrid(widget);
  // Captions are square-cornered strips.
  const radius = widget.kind === 'caption' ? 0 : RADIUS;
  // The remove badge sits on the paper's corner, not the cell's.
  const badgeAt = widget.kind === 'stamp' ? stampInset(rect.width, rect.height) : { x: 0, y: 0 };
  const x = useSharedValue(rect.x);
  const y = useSharedValue(rect.y);
  const w = useSharedValue(rect.width);
  const h = useSharedValue(rect.height);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startW = useSharedValue(0);
  const startH = useSharedValue(0);
  // The size the widget settles at: its current size, or while resizing, the nearest one to the finger.
  const targetW = useSharedValue(rect.width);
  const targetH = useSharedValue(rect.height);
  const dragging = useSharedValue(false);
  const resizing = useSharedValue(false);
  const scale = useSharedValue(1);
  const rotation = useSharedValue(0);
  const badge = useSharedValue(editing ? 1 : 0);
  // Read inside gestures, so entering edit mode mid-press doesn't reconfigure them.
  const editingSV = useSharedValue(editing);

  // Spring to the widget's place and size whenever they change, unless it's under the finger.
  useEffect(() => {
    targetW.set(rect.width);
    targetH.set(rect.height);
    if (!resizing.value) {
      w.set(withSpring(rect.width, SPRING));
      h.set(withSpring(rect.height, SPRING));
    }
    if (!dragging.value) {
      x.set(withSpring(rect.x, SPRING));
      y.set(withSpring(rect.y, SPRING));
    }
  }, [rect.x, rect.y, rect.width, rect.height, x, y, w, h, dragging, resizing, targetW, targetH]);

  // Edit mode: every widget wobbles slightly out of step with the others,
  // except a note being typed into.
  const typing = noteEditing !== undefined;
  useEffect(() => {
    editingSV.set(editing);
    badge.set(withTiming(editing ? 1 : 0, { duration: 180 }));
    if (editing && !typing) {
      const half = 115 + Math.random() * 30;
      rotation.set(
        withDelay(
          Math.random() * 120,
          withRepeat(withSequence(withTiming(-JIGGLE_DEG, { duration: half }), withTiming(JIGGLE_DEG, { duration: half })), -1, true),
        ),
      );
    } else {
      cancelAnimation(rotation);
      rotation.set(withTiming(0, { duration: 120 }));
    }
  }, [editing, typing, rotation, badge, editingSV]);

  const longPress = Gesture.LongPress()
    .enabled(!typing)
    .minDuration(350)
    .onStart(() => {
      if (!editingSV.value) runOnJS(onLongPress)();
    });

  // Outside edit mode, holding then moving picks the widget up straight away (as on iOS).
  const pan = Gesture.Pan()
    .enabled(!typing)
    .activateAfterLongPress(editing ? 120 : 350)
    .onStart(() => {
      dragging.set(true);
      startX.set(x.value);
      startY.set(y.value);
      scale.set(withSpring(1.06, SPRING));
      runOnJS(onMoveStart)();
    })
    .onUpdate((e) => {
      // Widgets stay within the grid across, and below its top; stickers are kept in when dropped.
      const nextX = startX.value + e.translationX;
      const nextY = startY.value + e.translationY;
      x.set(floats ? nextX : Math.min(Math.max(nextX, 0), GRID_WIDTH - w.value));
      y.set(floats ? nextY : Math.max(0, nextY));
    })
    .onFinalize(() => {
      if (!dragging.value) return;
      dragging.set(false);
      scale.set(withSpring(1, SPRING));
      runOnJS(onMoveEnd)(widget.id, x.value, y.value);
    });

  const tap = Gesture.Tap()
    .enabled(!typing)
    .maxDuration(300)
    .onEnd((_e, success) => {
      if (success) runOnJS(onTap)(widget);
    });

  const gesture = Gesture.Exclusive(Gesture.Simultaneous(longPress, pan), tap);

  // Drag the corner: the widget stretches with the finger, then settles at
  // whichever of its sizes is nearest when let go.
  const bounds = sizeBounds(widget);
  const resize = Gesture.Pan()
    .minDistance(1)
    .onStart(() => {
      resizing.set(true);
      cancelAnimation(w);
      cancelAnimation(h);
      startW.set(w.value);
      startH.set(h.value);
      runOnJS(onResizeStart)(widget.id);
    })
    .onUpdate((e) => {
      const width = startW.value + e.translationX;
      const height = startH.value + e.translationY;
      w.set(rubberBand(width, bounds.minWidth, bounds.maxWidth));
      h.set(rubberBand(height, bounds.minHeight, bounds.maxHeight));
      runOnJS(onResizeMove)(widget.id, width, height);
    })
    .onFinalize(() => {
      if (!resizing.value) return;
      resizing.set(false);
      w.set(withSpring(targetW.value, SPRING));
      h.set(withSpring(targetH.value, SPRING));
      runOnJS(onResizeEnd)();
    });

  const container = useAnimatedStyle(() => ({
    position: 'absolute',
    left: x.value - BLEED,
    top: y.value - BLEED,
    width: w.value + BLEED * 2,
    height: h.value + BLEED * 2,
    padding: BLEED,
    // Stamps float above the grid's widgets; whatever's being moved goes above everything.
    zIndex: dragging.value || resizing.value ? 10 : floats ? 1 : 0,
    transform: [{ scale: scale.value }, { rotate: `${dragging.value ? 0 : rotation.value}deg` }],
  }));
  const face = useAnimatedStyle(() => ({ width: w.value, height: h.value }));
  const controls = useAnimatedStyle(() => ({
    opacity: badge.value,
    transform: [{ scale: 0.4 + badge.value * 0.6 }],
  }));
  const handle = useAnimatedStyle(() => ({ opacity: badge.value }));

  return (
    <Animated.View style={container}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[face, { borderRadius: radius, overflow: 'hidden' }]}>
          {/* Fills the face, so the card stretches mid-resize while its contents keep the nearest size's layout. */}
          <WidgetView
            widget={widget}
            width={rect.width}
            height={rect.height}
            radius={radius}
            noteEditing={noteEditing}
            outline={editing || typing}
            fill
          />
        </Animated.View>
      </GestureDetector>
      {editing ? (
        <>
          <Animated.View style={[{ position: 'absolute', left: badgeAt.x, top: badgeAt.y }, controls]}>
            <Pressable onPress={() => onRemove(widget)} accessibilityRole="button" accessibilityLabel="Remove widget" hitSlop={8}>
              <Glass
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 11,
                    height: 2.5,
                    borderRadius: 2,
                    backgroundColor: colors.onBoard,
                  }}
                />
              </Glass>
            </Pressable>
          </Animated.View>
          {resizable ? (
            <GestureDetector gesture={resize}>
              <Animated.View
                accessibilityLabel="Resize widget"
                style={[
                  {
                    position: 'absolute',
                    right: BLEED - HANDLE_OVERHANG,
                    bottom: BLEED - HANDLE_OVERHANG,
                    width: HANDLE_BOX,
                    height: HANDLE_BOX,
                  },
                  handle,
                ]}
              >
                <Svg width={HANDLE_BOX} height={HANDLE_BOX}>
                  <Path d={BRACKET} fill="none" stroke={colors.resizeHandleEdge} strokeWidth={1.5} />
                  <Path d={BRACKET} fill={colors.resizeHandle} stroke={colors.resizeHandleRim} strokeWidth={0.75} />
                </Svg>
              </Animated.View>
            </GestureDetector>
          ) : null}
        </>
      ) : null}
    </Animated.View>
  );
}

type CanvasProps = {
  widgets: Widget[];
  editing: boolean;
  /** The note being typed into, if any. */
  typingId: string | null;
  onNoteSave: (id: string, text: string) => void;
  onNoteDone: () => void;
  onEnterEdit: () => void;
  onOpen: (w: Widget) => void;
  /** New positions or sizes, after a move or resize ends. */
  onChange: (next: Widget[]) => void;
  onRemove: (w: Widget) => void;
  /** True while a widget is being moved or resized, so the page can stop scrolling. */
  onDragChange: (active: boolean) => void;
};

/**
 * The day's widgets on a grid that can have gaps. Tap to open, hold to edit,
 * drag to move (it drops into a column, at any height with room), drag the corner to resize.
 */
export function WidgetCanvas({
  widgets,
  editing,
  typingId,
  onNoteSave,
  onNoteDone,
  onEnterEdit,
  onOpen,
  onChange,
  onRemove,
  onDragChange,
}: CanvasProps) {
  // While resizing, the canvas shows its own copy and saves it when the finger lifts.
  const [preview, setPreview] = useState<Widget[] | null>(null);
  const previewRef = useRef<Widget[] | null>(null);
  // What's being typed into a caption, before it's saved, so the strip grows with each keystroke.
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const shown = (preview ?? widgets).map((w) => (w.kind === 'caption' && draft?.id === w.id ? { ...w, text: draft.text } : w));
  // While resizing, that widget keeps its place and the others make way.
  const [resizingId, setResizingId] = useState<string | null>(null);
  const resizingRef = useRef<string | null>(null);
  const { rects } = layout(shown, resizingId ?? undefined);

  function enterEdit() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onEnterEdit();
  }

  function moveEnd(id: string, x: number, y: number) {
    onDragChange(false);
    onChange(place(widgets, id, x, y));
  }

  function resizeStart(id: string) {
    resizingRef.current = id;
    setResizingId(id);
    previewRef.current = widgets;
    setPreview(widgets);
    onDragChange(true);
  }

  /**
   * Snap to whichever of the widget's sizes is closest to where the corner is,
   * or for a full-width note or photo, follow the corner's height.
   */
  function resizeMove(id: string, width: number, height: number) {
    const current = previewRef.current;
    const widget = current?.find((w) => w.id === id);
    if (!current || !widget) return;
    const next = resizeTo(widget, width, height);
    const before = sizeOfWidget(widget);
    const after = sizeOfWidget(next);
    if (before.width === after.width && before.height === after.height) return;
    previewRef.current = current.map((w) => (w.id === id ? next : w));
    setPreview(previewRef.current);
    // A tick on each snap, not on every point of a free stretch.
    if (!hasFreeHeight(next) || before.width !== after.width) void Haptics.selectionAsync();
  }

  function resizeEnd() {
    const final = previewRef.current;
    const id = resizingRef.current;
    resizingRef.current = null;
    previewRef.current = null;
    setPreview(null);
    setResizingId(null);
    onDragChange(false);
    const before = widgets.find((w) => w.id === id);
    const after = final?.find((w) => w.id === id);
    if (!final || !id || !before || !after) return;
    const was = sizeOfWidget(before);
    const now = sizeOfWidget(after);
    if (was.width !== now.width || was.height !== now.height) onChange(makeRoom(final, id));
  }

  return (
    <>
      {shown.map((w) => (
        <CanvasItem
          key={w.id}
          widget={w}
          rect={rects[w.id]}
          editing={editing}
          noteEditing={
            w.id === typingId
              ? {
                  onSave: (text) => onNoteSave(w.id, text),
                  onDone: () => {
                    setDraft(null);
                    onNoteDone();
                  },
                  onDraft: w.kind === 'caption' ? (text) => setDraft({ id: w.id, text }) : undefined,
                }
              : undefined
          }
          onLongPress={enterEdit}
          onTap={onOpen}
          onMoveStart={() => onDragChange(true)}
          onMoveEnd={moveEnd}
          onRemove={onRemove}
          onResizeStart={resizeStart}
          onResizeMove={resizeMove}
          onResizeEnd={resizeEnd}
        />
      ))}
    </>
  );
}
