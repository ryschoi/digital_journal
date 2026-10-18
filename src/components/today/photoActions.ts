import { ActionSheetIOS, Platform } from 'react-native';

import { pickPhoto, takePhoto, type PickedPhoto } from '@/widgets/photo';

export type PhotoChoice = { photo: PickedPhoto } | { remove: true } | null;

/**
 * iOS: the system action sheet (Choose from Library / Take Photo / Remove),
 * then the system picker or camera. Elsewhere: straight to the photo library.
 */
export function choosePhoto({ title, canRemove }: { title: string; canRemove: boolean }): Promise<PhotoChoice> {
  const fromLibrary = async () => {
    const photo = await pickPhoto();
    return photo ? { photo } : null;
  };
  if (Platform.OS !== 'ios') return fromLibrary();

  const options = ['Choose from Library', 'Take Photo', ...(canRemove ? ['Remove Photo'] : []), 'Cancel'];
  return new Promise((resolve, reject) => {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: canRemove ? 2 : undefined },
      (i) => {
        const run = async (): Promise<PhotoChoice> => {
          if (i === 0) return fromLibrary();
          if (i === 1) {
            const photo = await takePhoto();
            return photo ? { photo } : null;
          }
          if (canRemove && i === 2) return { remove: true };
          return null;
        };
        run().then(resolve, reject);
      },
    );
  });
}
