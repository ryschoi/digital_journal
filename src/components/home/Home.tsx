import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import { Calendar } from '@/components/calendar/Calendar';
import { DayBoard } from '@/components/today/DayBoard';
import { dayKey } from '@/entries/entries';
import { useTheme } from '@/theme/useTheme';

type HomeActions = {
  /** Shows a day on the day page and slides to it. */
  openDay: (day: string) => void;
  /** Slides over to the calendar. */
  showCalendar: () => void;
  /** Stops the pages from swiping, while a swipe or drag means something else. */
  setLocked: (locked: boolean) => void;
};

const HomeContext = createContext<HomeActions>({ openDay: () => {}, showCalendar: () => {}, setLocked: () => {} });

export const useHome = () => useContext(HomeContext);

/** Keeps the pages from swiping while `locked` is true. */
export function useHomeLock(locked: boolean) {
  const { setLocked } = useHome();
  useEffect(() => {
    setLocked(locked);
    return () => setLocked(false);
  }, [locked, setLocked]);
}

const DAY = 0;
const CALENDAR = 1;

/**
 * The app's two pages side by side, swiped between like Instagram's: the day on
 * the left, the calendar on the right. There's no history: wherever you go is
 * where you are, so there's nothing to go back to.
 */
export function Home() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollViewInstance>(null);
  const [day, setDay] = useState(dayKey);
  const [locked, setLocked] = useState(false);
  const page = useRef(DAY);

  // Stays on the same page when the screen changes size (rotation, or a browser window).
  useEffect(() => {
    pager.current?.scrollTo({ x: page.current * width, animated: false });
  }, [width]);

  const home = useMemo<HomeActions>(() => {
    const go = (to: number) => {
      page.current = to;
      pager.current?.scrollTo({ x: to * width, animated: true });
    };
    return {
      openDay: (d) => {
        setDay(d);
        go(DAY);
      },
      showCalendar: () => go(CALENDAR),
      setLocked,
    };
  }, [width]);

  return (
    <HomeContext.Provider value={home}>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        scrollEnabled={!locked}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => (page.current = Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={64}
        style={{ flex: 1, backgroundColor: colors.board }}
      >
        <View style={{ width }}>
          {/* Keyed by day, so editing and typing start fresh on each day. */}
          <DayBoard key={day} day={day} />
        </View>
        <View style={{ width }}>
          <Calendar />
        </View>
      </ScrollView>
    </HomeContext.Provider>
  );
}
