import { memo } from 'react';
import { View } from 'react-native';

import { useHeaderHeight } from '@/components/BoardHeader';
import { CollectionGrid } from '@/components/collections/CollectionGrid';
import type { Collection, Post } from '@/posts/types';

/** The Collections page: your collections as a row of covers, like the Songs page. It starts below the header. */
export const CollectionsPage = memo(function CollectionsPage({ posts, collections, premade }: { posts: Post[]; collections: Collection[]; premade: Collection[] }) {
  const headerHeight = useHeaderHeight();
  return (
    <View style={{ flex: 1, paddingTop: headerHeight }}>
      <CollectionGrid collections={collections} premade={premade} posts={posts} />
    </View>
  );
});
