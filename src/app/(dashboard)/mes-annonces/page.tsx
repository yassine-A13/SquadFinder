import { MyPostsList } from "@/components/shared/my-posts-list";
import { getMyPosts } from "@/server/actions/posts";

type MyPostsPageProps = {
  searchParams: Promise<{ saved?: string | string[] }>;
};

export default async function MyPostsPage({ searchParams }: MyPostsPageProps) {
  const [posts, params] = await Promise.all([getMyPosts(), searchParams]);
  const saved = Array.isArray(params.saved) ? params.saved[0] : params.saved;
  const successMessage =
    saved === "created"
      ? "Annonce publiée avec succès."
      : saved === "updated"
        ? "Annonce modifiée avec succès."
        : undefined;

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Mes annonces</h2>
        <p className="text-sm text-muted-foreground">
          Retrouvez ici vos annonces, leur statut et le nombre de candidatures recues.
        </p>
      </div>
      <MyPostsList posts={posts} successMessage={successMessage} />
    </section>
  );
}
