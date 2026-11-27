import { BlogPostDetailView } from '../../../features/blog/blog-post-detail-view';

export default async function BlogPostDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BlogPostDetailView postId={id} />;
}
