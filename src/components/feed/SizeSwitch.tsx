import type { SongSize } from '@/posts/types';

import { SIZES } from './coverSizes';
import { Segmented } from './Segmented';

/** A frosted pill for a song's cover size, like the board's other glass controls. iOS uses the system's segmented control (SizeSwitch.ios.tsx). */
export function SizeSwitch({ value, onChange }: { value: SongSize; onChange: (size: SongSize) => void }) {
  return <Segmented glass options={SIZES.map((s) => ({ value: s.size, label: s.label }))} value={value} onChange={onChange} />;
}
