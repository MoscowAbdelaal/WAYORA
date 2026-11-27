import { EditBlogPostView } from '../../../../features/blog/edit-blog-post-view';

export default async function EditBlogPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EditBlogPostView postId={id} />;
}
