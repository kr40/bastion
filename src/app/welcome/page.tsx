import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeFlow } from "@/components/onboarding/WelcomeFlow";

export const metadata: Metadata = { title: "Welcome" };

async function Welcome({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const q = await searchParams;
  const initialStep = q.step === "tools" ? 3 : q.step === "repertoire" ? 2 : q.step === "games" ? 1 : 0;
  return <WelcomeFlow initialStep={initialStep} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[700px] px-4 py-12"><div className="skeleton h-96 w-full rounded-panel" /></div>}>
      <Welcome searchParams={searchParams} />
    </Suspense>
  );
}
