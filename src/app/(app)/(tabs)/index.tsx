import { Feed } from '@/components/feed/Feed';
import { useHome } from '@/components/home/Home';

export default function FeedScreen() {
  const { posts, focus } = useHome();
  return <Feed posts={posts} focus={focus} />;
}
