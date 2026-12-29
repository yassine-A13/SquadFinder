 "use client";

 import { useState, useTransition } from "react";

import Link from "next/link";
 import { useRouter } from "next/navigation";

import { closePost, deletePost } from "@/server/actions/posts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Announcement } from "@/types";

export function MyPostsList({
  posts,
  successMessage,
}: {
  posts: Announcement[];
  successMessage?: string;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(
    successMessage ? { text: successMessage, error: false } : null,
  );
  const [isPending, startTransition] = useTransition();

  const runPostAction = (action: () => Promise<{ ok: boolean; message: string }>) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await action();
        setFeedback({ text: result.message, error: !result.ok });
        if (result.ok) {
          router.refresh();
        }
      } catch (error) {
        console.error("Updating announcement failed", error);
        setFeedback({
          text: "Impossible de modifier l'annonce pour le moment. Réessayez.",
          error: true,
        });
      }
    });
  };

  return (
    <div className="grid gap-4">
      {feedback ? (
        <p
          aria-live="polite"
          className={`text-sm ${feedback.error ? "text-destructive" : "text-muted-foreground"}`}
          role="status"
        >
          {feedback.text}
        </p>
      ) : null}
      {!posts.length ? (
        <p className="text-sm text-muted-foreground">Vous n&apos;avez pas encore publié d&apos;annonce.</p>
      ) : null}
      {posts.map((post) => (
        <Card key={post.id}>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{post.game}</Badge>
                <Badge variant={post.status === "OPEN" ? "default" : "outline"}>
                  {post.status === "OPEN" ? "Ouverte" : "Fermée"}
                </Badge>
              </div>
              <CardTitle>{post.title}</CardTitle>
              <CardDescription>
                {post.city} •{" "}
                {new Date(post.matchDate).toLocaleDateString("fr-FR", { timeZone: "UTC" })} •{" "}
                {post.level}
              </CardDescription>
            </div>
            <DropdownMenu>
              <DropdownMenuContent>
                <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
                <div className="space-y-1">
                  <DropdownMenuItem>
                    <Link className="w-full" href={`/creer-annonce?edit=${post.id}`}>
                      Modifier
                    </Link>
                  </DropdownMenuItem>
                  {post.status === "OPEN" ? (
                    <DropdownMenuItem>
                      <button
                        className="w-full text-left"
                        disabled={isPending}
                        onClick={() => runPostAction(() => closePost(post.id))}
                        type="button"
                      >
                        Fermer
                      </button>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem className="text-destructive">
                    <button
                      className="w-full text-left"
                      disabled={isPending}
                      onClick={() => runPostAction(() => deletePost(post.id))}
                      type="button"
                    >
                      Supprimer
                    </button>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>{post.description}</p>
            <div className="flex flex-wrap gap-4">
              <span>
                Match:{" "}
                {new Date(post.matchDate).toLocaleDateString("fr-FR", { timeZone: "UTC" })} à{" "}
                {post.matchTime} UTC
              </span>
              <span>Places restantes: {post.slotsOpen} / {post.playersNeeded}</span>
              <span>Candidatures recues: {post.applicationsCount}</span>
            </div>
            <Link href={`/annonces/${post.id}`}>
              <Button size="sm" variant="outline">Voir l&apos;annonce</Button>
            </Link>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
