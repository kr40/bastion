import type { Metadata } from "next";
import { Suspense } from "react";
import { PlayerView } from "@/components/players/PlayerView";
import { BackLink } from "@/components/ui/BackLink";

type Params = Promise<{ key: string }>;

// One page is prerendered so the route's shell is built ahead; every other player renders on request.
export function generateStaticParams() {
  return [{ key: "You" }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: decodeURIComponent((await params).key) };
}

async function Player({ params }: { params: Params }) {
  const name = decodeURIComponent((await params).key);
  return (
    <>
      <BackLink href="/games/players" label="Players" />
      <PlayerView name={name} />
    </>
  );
}

export default function PlayerPage({ params }: { params: Params }) {
  return (
    <div className="page">
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <Player params={params} />
      </Suspense>
    </div>
  );
}
