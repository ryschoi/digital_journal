import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Keyboard, Platform, Text as RNText, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { newWidgetId, parseDayKey } from '@/entries/entries';
import { useDay } from '@/entries/useEntries';
import { useTheme } from '@/theme/useTheme';
import { GAP, layout, place } from '@/widgets/layout';
import { pickPhoto, takePhoto } from '@/widgets/photo';
import type { Widget } from '@/widgets/types';

import { AddFan, type AddOption } from './AddFan';
import { GlassButton } from './Glass';
import { Icon } from './Icon';
import { choosePhoto } from './photoActions';
import { SongSheet } from './SongSheet';
import { WidgetEditor, type EditableWidget } from './WidgetEditor';
import { WidgetCanvas } from './WidgetCanvas';

/** Space around the widgets, matching the iOS Home Screen's side margins. */
const PAD = 28;
/** Header: buttons and date, 10pt below the status bar (Figma 53:70). */
const HEADER_ROW = 36;

function confirmRemove(onConfirm: () => void) {
  const message = "What's in it will be deleted from this day.";
  if (Platform.OS === 'web') {
    if (window.confirm(`Remove widget? ${message}`)) onConfirm();
    return;
  }
  Alert.alert('Remove widget?', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: onConfirm },
  ]);
}

/**
 * One day's entry: a date header over a grid of widgets that scrolls down. Hold anywhere to edit, as on the iOS Home Screen.
 */
export function DayBoard({ day, isToday }: { day: string; isToday: boolean }) {
  const { colors, space, type } = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const { widgets, loading, update } = useDay(day);
  // How far the canvas is scrolled, so new widgets land in view.
  const scroll = useRef(0);

  const headerHeight = insets.top + 10 + HEADER_ROW + GAP * 2;
  // Two columns across; the canvas reaches past the widgets so there's always room to drag them further down.
  const used = layout(widgets);
  const canvasWidth = screen.width - PAD * 2;
  const canvasHeight = Math.max(screen.height - headerHeight - PAD, used.height + screen.height * 0.5);

  const [editing, setEditing] = useState(false);
  // The fan of things to add, and the link sheet for a song picked from it.
  const [fanOpen, setFanOpen] = useState(false);
  const [songOpen, setSongOpen] = useState(false);
  // The note whose text is being typed in place.
  const [typingId, setTypingId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const date = parseDayKey(day);
  // Header reads "Wed Oct 14", weekday regular and date semibold (Figma 53:70).
  const shortWeekday = date.toLocaleDateString(undefined, { weekday: 'short' });
  const shortMonthDay = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const editable = widgets.find((w): w is EditableWidget => w.id === editId && w.kind !== 'note' && w.kind !== 'caption') ?? null;
  const typing = widgets.find((w) => w.id === typingId);

  function open(w: Widget) {
    // Tapping a widget opens its options: the text for a note or caption, the link for a song, the photo for a photo or stamp.
    if (w.kind === 'note' || w.kind === 'caption') setTypingId(w.id);
    else if ((w.kind === 'photo' || w.kind === 'stamp') && Platform.OS === 'ios') void changePhoto(w);
    else setEditId(w.id);
  }

  // iOS: the system action sheet, as in Photos and Contacts.
  async function changePhoto(w: Widget) {
    try {
      const choice = await choosePhoto({ title: 'Change Image', canRemove: true });
      if (!choice) return;
      if ('remove' in choice) update((ws) => ws.filter((x) => x.id !== w.id));
      else update((ws) => ws.map((x) => (x.id === w.id && (x.kind === 'photo' || x.kind === 'stamp') ? { ...x, ...choice.photo } : x)));
    } catch (e) {
      Alert.alert("Couldn't change the photo", e instanceof Error ? e.message : String(e));
    }
  }

  function add(w: Widget) {
    // New widgets land at the top-left of what's on screen, in the nearest free spot.
    update((ws) => place([...ws, w], w.id, 0, scroll.current));
    if (w.kind === 'note' || w.kind === 'caption') setTypingId(w.id);
  }

  async function choose(option: AddOption) {
    setFanOpen(false);
    if (option === 'note') return add({ id: newWidgetId(), kind: 'note', size: 'medium', text: '' });
    if (option === 'song') return setSongOpen(true);
    if (option === 'stamp') return addStamp();
    if (option === 'caption') return add({ id: newWidgetId(), kind: 'caption', size: 'xs', text: '', tone: 'white' });
    try {
      const photo = option === 'camera' ? await takePhoto() : await pickPhoto();
      if (photo) add({ id: newWidgetId(), kind: 'photo', size: 'small', ...photo });
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : String(e));
    }
  }

  // A stamp's photo can come from the library or the camera (iOS asks which, as when changing a photo).
  async function addStamp() {
    try {
      const choice = await choosePhoto({ title: 'Add Stamp', canRemove: false });
      if (choice && 'photo' in choice) add({ id: newWidgetId(), kind: 'stamp', size: 'small', ...choice.photo });
    } catch (e) {
      Alert.alert("Couldn't add the stamp", e instanceof Error ? e.message : String(e));
    }
  }

  const remove = (w: Widget) => confirmRemove(() => update((ws) => ws.filter((x) => x.id !== w.id)));

  const saveNote = (id: string, text: string) =>
    update((ws) => ws.map((x) => (x.id === id && (x.kind === 'note' || x.kind === 'caption') ? { ...x, text } : x)));

  // A caption left empty when the keyboard closes isn't kept.
  function doneTyping() {
    const id = typingId;
    setTypingId(null);
    if (typing?.kind === 'caption') update((ws) => ws.filter((x) => !(x.id === id && x.kind === 'caption' && !x.text.trim())));
  }

  // The style switch while typing: a note's box on or off, a caption's strip white or black.
  function toggleStyle() {
    update((ws) =>
      ws.map((x) => {
        if (x.id !== typingId) return x;
        if (x.kind === 'note') return { ...x, boxed: x.boxed === false };
        if (x.kind === 'caption') return { ...x, tone: x.tone === 'white' ? 'black' : 'white' };
        return x;
      }),
    );
  }

  const styleToggle =
    typing?.kind === 'note' ? (
      <GlassButton
        icon={
          typing.boxed === false ? (
            <Icon ios="square.dashed" material="select" size={16} color={colors.onBoard} />
          ) : (
            <Icon ios="square.fill" material="square" size={16} color={colors.onBoard} />
          )
        }
        onPress={toggleStyle}
        accessibilityLabel={typing.boxed === false ? 'Show box' : 'Hide box'}
      />
    ) : typing?.kind === 'caption' ? (
      <GlassButton
        icon={<Icon ios="circle.lefthalf.filled" material="contrast" size={16} color={colors.onBoard} />}
        onPress={toggleStyle}
        accessibilityLabel={typing.tone === 'white' ? 'Black background' : 'White background'}
      />
    ) : null;

  const left = editing ? (
    <GlassButton
      icon={<Icon ios="plus" material="add" size={16} color={colors.onBoard} />}
      onPress={() => setFanOpen(true)}
      accessibilityLabel="Add widget"
    />
  ) : !isToday ? (
    <GlassButton
      icon={<Icon ios="chevron.left" material="chevron_left" size={16} color={colors.onBoard} />}
      onPress={() => router.back()}
      accessibilityLabel="Back"
    />
  ) : (
    <View />
  );

  // While typing, Done closes the keyboard; otherwise it finishes edit mode.
  const right = typingId ? (
    <View style={{ flexDirection: 'row', gap: space[2] }}>
      {styleToggle}
      <GlassButton label="Done" onPress={() => Keyboard.dismiss()} />
    </View>
  ) : editing ? (
    <GlassButton label="Done" onPress={() => setEditing(false)} />
  ) : (
    <GlassButton
      icon={<Icon ios="calendar" material="calendar_month" size={16} color={colors.onBoard} />}
      onPress={() => router.push('/days')}
      accessibilityLabel="All days"
    />
  );

  function enterEdit() {
    if (editing) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setEditing(true);
  }

  function tapBackground() {
    if (typingId) Keyboard.dismiss();
    else setEditing(false);
  }

  // Empty space behind the widgets: hold to edit, tap to finish (or to close
  // the keyboard). It sits behind the widgets rather than around them, so
  // touches on widgets never reach it.
  const background = Gesture.Exclusive(
    Gesture.LongPress()
      .minDuration(350)
      .onStart(() => {
        runOnJS(enterEdit)();
      }),
    Gesture.Tap().onEnd((_e, success) => {
      if (success) runOnJS(tapBackground)();
    }),
  );

  const empty = !loading && widgets.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.board }}>
      <ScrollView
        scrollEnabled={!dragging}
        // Keeps a note being typed into above the keyboard.
        automaticallyAdjustKeyboardInsets
        onScroll={(e) => (scroll.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={64}
        contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom }}
      >
        <View style={{ width: canvasWidth + PAD * 2, height: canvasHeight + PAD }}>
          <GestureDetector gesture={background}>
            <View style={StyleSheet.absoluteFill} />
          </GestureDetector>
          {/* Widget positions are measured from here, inside the margin. */}
          <View pointerEvents="box-none" style={{ position: 'absolute', left: PAD, top: 0, width: canvasWidth, height: canvasHeight }}>
            <WidgetCanvas
              widgets={widgets}
              editing={editing}
              typingId={typingId}
              onNoteSave={saveNote}
              onNoteDone={doneTyping}
              onEnterEdit={() => setEditing(true)}
              onOpen={open}
              onChange={(next) => update(() => next)}
              onRemove={remove}
              onDragChange={setDragging}
            />
          </View>
        </View>
      </ScrollView>

      {/* Header stays put while the canvas scrolls under it. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: headerHeight,
          paddingTop: insets.top + 10,
          paddingHorizontal: PAD,
          backgroundColor: colors.board,
        }}
      >
        <View
          pointerEvents="box-none"
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: HEADER_ROW }}
        >
          {left}
          {right}
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' }]}
          >
            <RNText style={[type.boardDate, { color: colors.onBoardMuted }]}>{shortWeekday}</RNText>
            <RNText style={[type.boardDateStrong, { color: colors.onBoardMuted }]}>{shortMonthDay}</RNText>
          </View>
        </View>
      </View>

      {empty && !fanOpen ? (
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', gap: space[4], padding: PAD }]}
        >
          <Text style={{ textAlign: 'center', color: colors.onBoard, opacity: 0.7 }}>
            Add a song, a photo or a few lines.{'\n'}Together they make a picture of the day.
          </Text>
          <Button label="Add Widget" onPress={() => setFanOpen(true)} />
        </View>
      ) : null}

      <AddFan visible={fanOpen} onChoose={(o) => void choose(o)} onClose={() => setFanOpen(false)} />

      {/* Above the fan, so it can close it again. */}
      {(!empty && !editing) || fanOpen ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + space[4], alignItems: 'center' }}
        >
          <GlassButton
            icon={
              fanOpen ? (
                <Icon ios="xmark" material="close" size={16} color={colors.onBoard} />
              ) : (
                <Icon ios="plus" material="add" size={16} color={colors.onBoard} />
              )
            }
            onPress={() => setFanOpen(!fanOpen)}
            accessibilityLabel={fanOpen ? 'Close' : 'Add widget'}
          />
        </View>
      ) : null}

      <SongSheet
        visible={songOpen}
        onAdd={(info) => {
          setSongOpen(false);
          add({ id: newWidgetId(), kind: 'spotify', size: 'medium', ...info });
        }}
        onClose={() => setSongOpen(false)}
      />
      <WidgetEditor
        widget={editable}
        onChange={(next) => update((ws) => ws.map((x) => (x.id === next.id ? next : x)))}
        onClose={() => setEditId(null)}
      />
    </View>
  );
}
