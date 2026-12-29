"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { applyToPost } from "@/server/actions/applications";

export function ApplyToPostButton({ postId }: { postId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submitApplication = () => {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await applyToPost(postId);
        setMessage(result.message);
        if (result.ok) {
          router.refresh();
        }
      } catch (error) {
        console.error("Applying to announcement failed", error);
        setMessage("Impossible d'envoyer la candidature pour le moment. Réessayez.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <Button disabled={isPending} onClick={submitApplication} type="button">
        {isPending ? "Envoi..." : "Postuler"}
      </Button>
      {message ? (
        <p aria-live="polite" className="text-sm text-muted-foreground" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
