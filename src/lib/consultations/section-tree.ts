import type { ConsultationDetail, ConsultationSection } from "@/types/consultation";

export interface SectionNode extends ConsultationSection {
  depth: number;
  children: SectionNode[];
}

/**
 * Build the tree from the API's flat, document-ordered list. Order is kept as
 * given (the draft's own order, gaps in its numbering included). A section whose
 * parent is missing is treated as top level rather than dropped.
 */
export function buildSectionTree(sections: readonly ConsultationSection[]): SectionNode[] {
  const nodes = new Map<string, SectionNode>();
  for (const s of sections) nodes.set(s.anchor, { ...s, depth: 0, children: [] });

  const roots: SectionNode[] = [];
  for (const s of sections) {
    const node = nodes.get(s.anchor)!;
    const parent = s.parent ? nodes.get(s.parent) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }

  const setDepth = (list: SectionNode[], depth: number, seen: Set<string>) => {
    for (const n of list) {
      if (seen.has(n.anchor)) continue;
      seen.add(n.anchor);
      n.depth = depth;
      setDepth(n.children, depth + 1, seen);
    }
  };
  setDepth(roots, 0, new Set());
  return roots;
}

/** DOM id for a section; the url fragment is `#s-<anchor>`. */
export const sectionDomId = (anchor: string) => `s-${anchor}`;

/** The anchor named by a url hash like `#s-3.10.17ga`, or null. */
export function anchorFromHash(hash: string): string | null {
  const raw = hash.replace(/^#/, "");
  if (!raw.startsWith("s-")) return null;
  try {
    return decodeURIComponent(raw.slice(2)) || null;
  } catch {
    return null;
  }
}

/**
 * Whole days left before the deadline day ends in Nepal (UTC+05:45): 0 on the
 * last day, -1 once it has passed.
 */
export function daysLeft(deadline: string, now: Date = new Date()): number {
  const ms = new Date(`${deadline}T23:59:59+05:45`).getTime() - now.getTime();
  if (Number.isNaN(ms)) return -1;
  return ms < 0 ? -1 : Math.floor(ms / 86_400_000);
}

/** Approved comments on the draft: on the document as a whole plus on every section. */
export function approvedCommentCount(
  c: Pick<ConsultationDetail, "document_comment_count" | "sections">,
): number {
  return c.document_comment_count + c.sections.reduce((sum, s) => sum + (s.comment_count ?? 0), 0);
}
