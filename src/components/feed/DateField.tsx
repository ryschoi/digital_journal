import { createElement, useState } from 'react';

import { DateCard } from './DateCard';

export type DateFieldProps = { value: number; onChange: (date: number) => void };

const pad = (n: number) => String(n).padStart(2, '0');
const toLocal = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** The post's date; tap it to change it, which shows the browser's own date and time input under it. */
export function DateField({ value, onChange }: DateFieldProps) {
  const [adjusting, setAdjusting] = useState(false);
  return (
    <DateCard value={value} adjusting={adjusting} onPress={() => setAdjusting((a) => !a)}>
      {createElement('input', {
        type: 'datetime-local',
        value: toLocal(value),
        'aria-label': 'Date',
        style: { colorScheme: 'dark', marginTop: 12, background: 'transparent', color: 'white', border: 0, font: 'inherit' },
        onChange: (e: { target: { value: string } }) => {
          const t = Date.parse(e.target.value);
          if (!Number.isNaN(t)) onChange(t);
        },
      })}
    </DateCard>
  );
}
