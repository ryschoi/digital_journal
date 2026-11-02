import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Text as RNText,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BOTTOM_SPACE, PAD } from "@/components/BoardHeader";
import { useHome } from "@/components/home/Home";
import { Text } from "@/components/ui";
import { parseDayKey, type Day } from "@/posts/days";
import { useTheme } from "@/theme/useTheme";

import { FooterBackdrop } from "./FooterBackdrop";
import { COLUMNS, MonthGrid, Weekdays } from "./MonthGrid";

export type Month = { year: number; month: number };

/** Weeks of a month that always show at once, without scrolling. */
const WEEKS = 5;
/** The room a month's name once took above the calendar, and the weekdays' line height. */
const LABEL_HEIGHT = 24;
const WEEKDAYS_HEIGHT = 14;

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

/** For now; later, the person's own. */
const NAME = "Rebecca Choi";
/** Hidden for now. */
const SHOW_NAME = false;
const SHOW_BACKDROP = false;
/** A month counts as in the window once it covers half of it. */
const VIEWABILITY = { viewAreaCoveragePercentThreshold: 50 };

/**
 * All days, months stacked top to bottom and scrolling freely in a window
 * right under the header, with room below for the footer. Opens on this
 * month; scroll up to go back. `onMonth` hears which month fills the window as
 * it scrolls. Once it's no longer `active` (another page is showing), it goes back to this month.
 */
export function MonthView({
  days,
  active,
  onMonth,
}: {
  days: Day[];
  active: boolean;
  onMonth: (month: Month | null) => void;
}) {
  const { colors, space, type } = useTheme();
  const { openDay } = useHome();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gridWidth = width - (PAD - space[2]) * 2;
  // The window is as tall as two-thirds of the page, less the weekdays above it, the room at the bottom, and the room a month's name
  // once took above it (so it stays the size it was), and never shorter than a whole five-week month (its days are square). The
  // footer gets what's left.
  const [page, setPage] = useState(0);
  const monthHeight =
    WEEKS * (gridWidth / COLUMNS) + (WEEKS - 1) * space[2] + space[6];
  const above = LABEL_HEIGHT + space[5] + WEEKDAYS_HEIGHT + space[2];
  const windowHeight = Math.max(
    monthHeight,
    (page * 2) / 3 - above - insets.bottom - BOTTOM_SPACE,
  );

  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  // `days` is newest first.
  const months = useMemo(() => monthsSince(days.at(-1)?.day), [days]);

  // The month that fills most of the window, for the header. Between two, the earlier one, as it's the one being scrolled to.
  const list = useRef<FlatList<Month>>(null);
  const viewable = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: { item: Month; index?: number | null }[];
    }) => {
      const top = viewableItems.reduce<{
        item: Month;
        index?: number | null;
      } | null>((a, b) => ((b.index ?? -1) > (a?.index ?? -1) ? b : a), null);
      if (top) onMonth(top.item);
    },
    [onMonth],
  );
  useEffect(() => {
    if (active) return;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    onMonth(null);
  }, [active, onMonth]);

  return (
    <View
      style={{ flex: 1 }}
      onLayout={(e) => setPage(e.nativeEvent.layout.height)}
    >
      <View style={{ paddingTop: space[5] }}>
        {/* Shown once, above every month. */}
        <View
          style={{ paddingHorizontal: PAD - space[2], paddingBottom: space[2] }}
        >
          <Weekdays width={gridWidth} />
        </View>

        <View style={{ height: windowHeight }}>
          <FlatList
            ref={list}
            onViewableItemsChanged={viewable}
            viewabilityConfig={VIEWABILITY}
            // Inverted, so it opens on this month at the bottom without measuring every month first.
            inverted
            showsVerticalScrollIndicator={false}
            data={months}
            keyExtractor={(m) => `${m.year}-${m.month}`}
            renderItem={({ item }) => (
              <View
                style={{
                  paddingHorizontal: PAD - space[2],
                  paddingBottom: space[6],
                }}
              >
                <MonthGrid
                  year={item.year}
                  month={item.month}
                  width={gridWidth}
                  days={byDay}
                  onOpen={openDay}
                />
              </View>
            )}
          />

          {days.length === 0 ? (
            <Text
              style={{
                color: colors.onBoardMuted,
                textAlign: "center",
                paddingHorizontal: PAD,
                paddingBottom: space[5],
              }}
            >
              Days you post on will collect here. Only you can see them.
            </Text>
          ) : null}
        </View>
      </View>

      {/* The footer, for your name and account details, down to the bottom of the screen. */}
      <View style={{ flex: 1 }}>
        {SHOW_BACKDROP ? <FooterBackdrop /> : null}
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            paddingHorizontal: PAD,
            paddingBottom: space[4],
            marginBottom: insets.bottom,
          }}
        >
          {SHOW_NAME ? (
            <RNText style={[type.profileName, { color: colors.onBoard }]}>
              {NAME}
            </RNText>
          ) : null}
        </View>
      </View>
    </View>
  );
}
