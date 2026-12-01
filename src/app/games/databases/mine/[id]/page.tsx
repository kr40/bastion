import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserDbView } from "@/components/games/UserDbView";
import { listUserDbs } from "@/server/userdb";

export const metadata: Metadata = { title: "My database" };

type Params = Promise<{ id: string }>;

// The route's shell is prerendered from one placeholder; the database itself is read per request.
export function generateStaticParams() {
  return [{ id: "0" }];
}

async function Mine({ params }: { params: Params }) {
  await connection();
  const id = Number((await params).id);
  const db = (await listUserDbs()).find((d) => d.id === id);
  if (!db) notFound();
  return (
    <>
      <UserDbView id={db.id} name={db.name} />
    </>
  );
}

export default function MinePage({ params }: { params: Params }) {
  return (
    <div className="page">
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <Mine params={params} />
      </Suspense>
    </div>
  );
}
