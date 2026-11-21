import { requireOptionalNativeModule } from 'expo';

/** What Apple Vision saw in a photo: each label it's fairly sure of, with its confidence (0 to 1), and how many faces. */
export type ImageLabels = { labels: Record<string, number>; faces: number };

type ImageLabelsModule = {
  /** `jpeg` is base64. */
  label(jpeg: string): Promise<ImageLabels>;
};

/** iOS only: null on Android and web, and in a build made before this module was added. */
export default requireOptionalNativeModule<ImageLabelsModule>('ImageLabels');
