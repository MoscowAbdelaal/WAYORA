import { BlogFeedView } from '../../features/blog/blog-feed-view';

export default async function BlogPage({
  searchParams,
}: {
  searchParams?: Promise<{ search?: string; tag?: string; page?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const requestedPage = Number(params.page);
  const initialPage =
    Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  return (
    <BlogFeedView
      initialSearch={params.search ?? ''}
      initialTag={params.tag ?? ''}
      initialPage={initialPage}
    />
  );
}
