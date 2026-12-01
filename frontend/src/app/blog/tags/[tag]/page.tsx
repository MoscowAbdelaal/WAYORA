import { TagPostsView } from '../../../../features/blog/tag-posts-view';

export default async function BlogTagPage({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = await params;
  return <TagPostsView tag={tag} />;
}
