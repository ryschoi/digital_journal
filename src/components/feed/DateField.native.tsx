import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform } from 'react-native';

import { DateCard } from './DateCard';
import type { DateFieldProps } from './DateField';

/** The post's date; tap it to change it. iOS opens the system's picker under it; Android steps through its date, then time, dialogs. */
export function DateField({ value, onChange }: DateFieldProps) {
  const [adjusting, setAdjusting] = useState(false);
  // Android's dialogs: the date first, then the time.
  const [step, setStep] = useState<'date' | 'time' | null>(null);
  const date = new Date(value);

  if (Platform.OS === 'ios') {
    return (
      <DateCard value={value} adjusting={adjusting} onPress={() => setAdjusting((a) => !a)}>
        <DateTimePicker value={date} mode="datetime" display="inline" themeVariant="dark" onChange={(_, picked) => picked && onChange(picked.getTime())} />
      </DateCard>
    );
  }

  const change = (e: DateTimePickerEvent, picked?: Date) => {
    if (e.type !== 'set' || !picked) return setStep(null);
    onChange(picked.getTime());
    setStep(step === 'date' ? 'time' : null);
  };
  return (
    <DateCard value={value} adjusting={false} onPress={() => setStep('date')}>
      {step ? <DateTimePicker value={date} mode={step} onChange={change} /> : null}
    </DateCard>
  );
}
