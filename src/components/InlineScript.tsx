/**
 * Runs a small script during HTML parsing (before first paint). On the client
 * the type is text/plain so React doesn't warn about rendering a <script>;
 * suppressHydrationWarning accepts the difference. Pattern from the Next.js
 * guide "Preventing flash before hydration".
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
