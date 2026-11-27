import { AuthorProfileView } from '../../../features/blog/author-profile-view';

export default async function AuthorProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AuthorProfileView authorId={id} />;
}
