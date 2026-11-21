/**
 * What photos are of, for sorting them: food, nature, people, animals, the city. Worked out on the device (iOS only, by
 * Apple's Vision framework; see `scene.ts`), never on a server.
 */
export const SUBJECTS = ['food', 'nature', 'people', 'animals', 'city'] as const;
export type Subject = (typeof SUBJECTS)[number];

/**
 * What Vision saw in a photo, kept with it in the encrypted entry: each of its labels it was fairly sure of, with its
 * confidence (0 to 1), and how many faces. The raw labels are kept, not just the subjects, so the subjects can be
 * changed later without looking at every photo again.
 */
export type Scene = { labels: Record<string, number>; faces: number };

/**
 * Vision's labels (out of its 1,303) that put a photo under each subject. Its labels nest, so a photo of a croissant is
 * also `baked_goods` and `food`; the broad ones catch most photos and the narrower ones catch the rest. `sky` and `outdoor`
 * are left out of nature, as they're in most photos of streets too.
 */
const LABELS: Record<Subject, readonly string[]> = {
  food: ['food', 'drink', 'dessert', 'fruit', 'vegetable', 'baked_goods'],
  nature: ['plant', 'flower', 'tree', 'foliage', 'grass', 'land', 'mountain', 'beach', 'water_body', 'ocean', 'lake', 'forest', 'sunset_sunrise', 'snow'],
  people: ['people', 'adult', 'child', 'baby', 'teen', 'crowd'],
  animals: ['animal', 'mammal', 'bird', 'dog', 'cat', 'insect', 'fish'],
  city: ['cityscape', 'skyscraper', 'street', 'road', 'building'],
};

/** Every label any subject looks for, to check them against Vision's own list. */
export const SUBJECT_LABELS = Object.values(LABELS).flat();

/** How sure Vision has to be of a label for it to count. Its labels are already only the ones it's usually right about. */
const SURE = 0.3;

/** A label this sure is kept with a photo; the rest are too faint to be any use and only make the entry bigger. */
const KEPT = 0.1;

/** Trims what Vision saw to what's worth keeping: faint labels dropped, confidences to two places. */
export function trimScene(scene: Scene): Scene {
  const labels: Record<string, number> = {};
  for (const [label, confidence] of Object.entries(scene.labels)) {
    if (confidence >= KEPT) labels[label] = Math.round(confidence * 100) / 100;
  }
  return { labels, faces: scene.faces };
}

/** What a photo is of, in `SUBJECTS` order. A face anywhere in it puts it under people. */
export function subjectsOf(scene: Scene): Subject[] {
  return SUBJECTS.filter(
    (subject) => (subject === 'people' && scene.faces > 0) || LABELS[subject].some((label) => (scene.labels[label] ?? 0) >= SURE),
  );
}

/** Whether a photo is of `subject`. */
export const isOf = (scene: Scene, subject: Subject) => subjectsOf(scene).includes(subject);
