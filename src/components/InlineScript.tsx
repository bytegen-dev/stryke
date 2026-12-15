"use client";

/**
 * A script that has to run before the first paint. The server writes it as JavaScript, so the browser runs it as the page is read. When React draws it again in the
 * browser, where it would not run anyway, it is marked as plain text, which stops React warning about it.
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
