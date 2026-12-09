import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/lib/utils";
import { SITE_URL } from "@/utils/seo";

// Article prose for the Engineering pages. The site has no typography plugin,
// so each element is styled here, on the measure of the site's other long reads.
const markdownComponents: Components = {
  h2: ({ node: _node, className, ...props }) => (
    <h2
      className={cn("mt-12 scroll-mt-28 text-2xl font-normal tracking-[-0.01em] text-primary first:mt-0 md:text-[1.75rem]", className)}
      {...props}
    />
  ),
  h3: ({ node: _node, className, ...props }) => (
    <h3 className={cn("mt-8 text-xl font-normal text-primary", className)} {...props} />
  ),
  p: ({ node: _node, className, ...props }) => (
    <p className={cn("mt-4 text-[16px] leading-7 text-foreground/85", className)} {...props} />
  ),
  ul: ({ node: _node, className, ...props }) => (
    <ul className={cn("mt-4 list-disc space-y-3 pl-5 text-[16px] leading-7 text-foreground/85", className)} {...props} />
  ),
  ol: ({ node: _node, className, ...props }) => (
    <ol className={cn("mt-4 list-decimal space-y-3 pl-5 text-[16px] leading-7 text-foreground/85", className)} {...props} />
  ),
  li: ({ node: _node, className, ...props }) => <li className={cn("pl-1", className)} {...props} />,
  strong: ({ node: _node, className, ...props }) => (
    <strong className={cn("font-medium text-primary", className)} {...props} />
  ),
  a: ({ node: _node, className, href, ...props }) => {
    // Off-site links open in a new tab; mailto and on-site links do not.
    const external = href?.startsWith("http") && !href.startsWith(SITE_URL);
    return (
      <a
        href={href}
        {...(external && { target: "_blank", rel: "noopener noreferrer" })}
        className={cn("font-medium text-primary underline underline-offset-4 decoration-primary/30 hover:decoration-primary", className)}
        {...props}
      />
    );
  },
  code: ({ node: _node, className, ...props }) => (
    <code className={cn("rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.875em] text-primary", className)} {...props} />
  ),
  // Tables scroll sideways inside their own box on a phone, not the page.
  table: ({ node: _node, className, ...props }) => (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-border/70">
      <table className={cn("w-full min-w-[32rem] border-collapse text-left text-[15px] leading-6", className)} {...props} />
    </div>
  ),
  thead: ({ node: _node, className, ...props }) => <thead className={cn("bg-muted", className)} {...props} />,
  th: ({ node: _node, className, ...props }) => (
    <th className={cn("px-4 py-3 font-medium text-primary", className)} {...props} />
  ),
  td: ({ node: _node, className, ...props }) => (
    <td className={cn("border-t border-border/70 px-4 py-3 align-top text-foreground/85", className)} {...props} />
  ),
};

/** One Engineering page's markdown, rendered as the article body. */
export function EngineeringMarkdown({ source }: Readonly<{ source: string }>) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
      {source}
    </ReactMarkdown>
  );
}
