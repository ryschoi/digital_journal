export type CalendarView = 'month' | 'songs' | 'photos';

/** The ways of looking back over your posts, in the switcher's order. */
export const VIEWS = [
  { view: 'month', label: 'Calendar', ios: 'calendar', material: 'calendar_month' },
  { view: 'songs', label: 'Music', ios: 'music.note', material: 'music_note' },
  { view: 'photos', label: 'Photos', ios: 'photo.on.rectangle', material: 'photo_library' },
] as const;
