import { memo } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_SPACE, useHeaderHeight } from '@/components/BoardHeader';
import { CollectionGrid } from '@/components/collections/CollectionGrid';
import type { Collection, Post } from '@/posts/types';

/** The Collections page: your collections, in a grid. It starts below the header and scrolls on up under it. */
export const CollectionsPage = memo(function CollectionsPage({ posts, collections, premade }: { posts: Post[]; collections: Collection[]; premade: Collection[] }) {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: insets.bottom + BOTTOM_SPACE }}>
      <CollectionGrid collections={collections} premade={premade} posts={posts} />
    </ScrollView>
  );
});
