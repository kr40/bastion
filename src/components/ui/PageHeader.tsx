import type { ReactNode } from "react";

/** The top of a working screen: optional back link, its name, section tabs, and actions on the right. */
export function PageHeader({
  back,
  title,
  tabs,
  actions,
  meta,
  className = "",
}: {
  back?: ReactNode;
  title: ReactNode;
  tabs?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 ${className}`}>
      {back && <div className="-mb-1 basis-full">{back}</div>}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">{title}</h1>
        {tabs}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>}
      {/* The line about the page goes under its title, on every page: beside the title it read as part of it. */}
      {meta && <div className="-mt-1.5 basis-full text-small text-ink-soft">{meta}</div>}
    </header>
  );
}
