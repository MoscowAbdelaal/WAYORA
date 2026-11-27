import { BlogFeedView } from '../../features/blog/blog-feed-view';

export default async function BlogPage({
  searchParams,
}: {
  searchParams?: Promise<{ search?: string; tag?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  return (
    <BlogFeedView
      initialSearch={params.search ?? ''}
      initialTag={params.tag ?? ''}
    />
  );
}
