import { useEffect, useMemo, useRef } from "react";
import {
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";

import { PAD } from "@/components/BoardHeader";
import { useHome } from "@/components/home/Home";
import { Text } from "@/components/ui";
import { parseDayKey, type Day } from "@/posts/days";
import { useTheme } from "@/theme/useTheme";

import { COLUMNS, MonthGrid, Weekdays } from "./MonthGrid";

export type Month = { year: number; month: number };

/** Weeks of a month that always show at once, without scrolling. */
const WEEKS = 5;
/**
 * The months fade out at the window's edges as they scroll past, rather than being cut off: over `TOP_FADE` at the top
 * (the window reaching `ABOVE` up behind the weekdays, so the fade barely touches a month's first week) and `BOTTOM_FADE`
 * at the bottom (in the room under the last week).
 */
const ABOVE = 12;
const TOP_FADE = 16;
const BOTTOM_FADE = 20;

/** Every month from the earliest post up to this one, newest first. */
function monthsSince(earliest: string | undefined): Month[] {
  const now = new Date();
  // TEMP: start from September 2026 to preview several months. Revert to `earliest ? parseDayKey(earliest) : now`.
  const start = new Date(2026, 8, 1);
  const months: Month[] = [];
  for (
    let d = new Date(start.getFullYear(), start.getMonth(), 1);
    d <= now;
    d.setMonth(d.getMonth() + 1)
  ) {
    months.push({ year: d.getFullYear(), month: d.getMonth() });
  }
  return months.reverse();
}

/** Turned upside down, so the newest month is at the bottom where it opens (as an inverted list does). */
const FLIPPED = { transform: [{ scaleY: -1 }] };

/**
 * All days, months stacked top to bottom and scrolling freely in a window one
 * month tall, at the top of the profile (collections are under it). Opens on this
 * month; scroll up inside it to go back. `onMonth` hears which month fills the window as
 * it scrolls. Once it's no longer `active` (another page is showing), it goes back to this month, and scrolls back to it
 * whenever `toThisMonth` counts up (a tap on the month and year above).
 */
export function MonthView({
  days,
  active,
  onMonth,
  toThisMonth,
}: {
  days: Day[];
  active: boolean;
  onMonth: (month: Month | null) => void;
  toThisMonth: number;
}) {
  const { colors, space } = useTheme();
  const { openDay } = useHome();
  const { width } = useWindowDimensions();
  const gridWidth = width - (PAD - space[2]) * 2;
  // The window is as tall as a whole five-week month (its days are square), and the room under it.
  // It reaches up a little behind the weekdays too, so a month scrolling out the top fades away there rather than being cut off.
  const windowHeight =
    WEEKS * (gridWidth / COLUMNS) + (WEEKS - 1) * space[2] + space[5] + ABOVE;

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  // `days` is newest first.
  const months = useMemo(() => monthsSince(days.at(-1)?.day), [days]);

  // The month that fills most of the window, for the header. Between two, the earlier one, as it's the one being scrolled to.
  // Months are laid out newest first from the bottom (flipped), so offsets count up from the bottom too. They're a plain scroll
  // view, not a list, since the profile around them scrolls too; there are only as many as months you've posted in.
  const list = useRef<ScrollViewInstance>(null);
  const frames = useRef(new Map<number, { y: number; height: number }>());
  const shownMonth = useRef<number | null>(null);
  const pick = (offset: number) => {
    let best = -1;
    let most = 0;
    frames.current.forEach(({ y, height }, i) => {
      const covered =
        Math.min(y + height, offset + windowHeight) - Math.max(y, offset);
      if (
        covered > most + 0.5 ||
        (Math.abs(covered - most) <= 0.5 && i > best)
      ) {
        best = i;
        most = covered;
      }
    });
    if (best < 0 || best === shownMonth.current || !months[best]) return;
    shownMonth.current = best;
    onMonth(months[best]);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    pick(e.nativeEvent.contentOffset.y);
  // This month is at the bottom, which (flipped) is where the list starts.
  useEffect(() => {
    if (toThisMonth) list.current?.scrollTo({ y: 0, animated: true });
  }, [toThisMonth]);
  useEffect(() => {
    if (active) return;
    list.current?.scrollTo({ y: 0, animated: false });
    shownMonth.current = null;
    onMonth(null);
  }, [active, onMonth]);

  return (
    <View>
      <View style={{ paddingTop: space[5] }}>
        {/* Shown once, above every month. */}
        {/* Over the window, which reaches up behind it, so the fade there doesn't cover the letters. */}
        <View
          style={{ paddingHorizontal: PAD - space[2], paddingBottom: space[2], zIndex: 1 }}
        >
          <Weekdays width={gridWidth} />
        </View>

        <View style={{ height: windowHeight, marginTop: -ABOVE }}>
          <ScrollView
            ref={list}
            style={FLIPPED}
            onScroll={onScroll}
            scrollEventThrottle={32}
            // Inside the profile's own scrolling.
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {months.map((item, i) => (
              <View
                key={`${item.year}-${item.month}`}
                onLayout={(e) => frames.current.set(i, e.nativeEvent.layout)}
                style={[
                  FLIPPED,
                  {
                    paddingHorizontal: PAD - space[2],
                    paddingBottom: space[6],
                  },
                ]}
              >
                <MonthGrid
                  year={item.year}
                  month={item.month}
                  width={gridWidth}
                  days={byDay}
                  onOpen={openDay}
                />
              </View>
            ))}
          </ScrollView>

          {days.length === 0 ? (
            <Text
              style={{
                color: colors.onBoardMuted,
                textAlign: "center",
                paddingHorizontal: PAD,
                paddingBottom: space[5],
              }}
            >
            Loading...
            </Text>
          ) : null}

          {/* The fades: the board's own colour over the window's edges, easing to clear, so they look like the months fading
              out. Drawn over the list rather than masking it, so its scrolling isn't touched. */}
          <View
            pointerEvents="none"
            style={{ position: "absolute", left: 0, right: 0, top: 0, height: TOP_FADE, backgroundImage: `linear-gradient(to bottom, ${colors.board}, transparent)` }}
          />
          <View
            pointerEvents="none"
            style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BOTTOM_FADE, backgroundImage: `linear-gradient(to top, ${colors.board}, transparent)` }}
          />
        </View>
      </View>
    </View>
  );
}
