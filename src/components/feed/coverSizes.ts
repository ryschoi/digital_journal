import type { SongSize } from '@/posts/types';

/** A song post's cover sizes, as offered while writing it. */
export const SIZES: { size: SongSize; label: string }[] = [
  { size: 'default', label: 'Small cover' },
  { size: 'large', label: 'Large cover' },
];
