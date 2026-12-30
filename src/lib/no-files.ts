// SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
// A build without files (VITE_NO_FILES=true): the records are there, our own documents and
// photos are not. With the setting off, everything here returns what it was given.
//
// The two texts live here, not in the locale files, which every reader downloads.
import i18n from "i18next";

import { getDocumentLinkUrl, isMissingFile, NO_FILES } from "@/utils/document-preview-url";

const TEXT = {
  file: { en: "This file is not available here", ne: "यो फाइल यहाँ उपलब्ध छैन" },
  photo: { en: "This photo is not available here", ne: "यो तस्बिर यहाँ उपलब्ध छैन" },
} as const;

export function missingText(what: keyof typeof TEXT): string {
  return TEXT[what][i18n.language?.startsWith("en") ? "en" : "ne"];
}

/** The photo's address, or undefined when this build doesn't have the photo. */
export function availablePhoto<T extends string | null | undefined>(url: T): T | undefined {
  return isMissingFile(url) ? undefined : url;
}

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

function replaceInTree(node: HastNode): void {
  const { properties } = node;
  if (node.tagName === "a" && typeof properties?.href === "string") {
    properties.href = getDocumentLinkUrl(properties.href);
  }
  if (node.tagName === "img" && isMissingFile(properties?.src as string | undefined)) {
    node.tagName = "span";
    node.properties = {};
    node.children = [{ type: "text", value: missingText("photo") }];
  }
  node.children?.forEach(replaceInTree);
}

/** Goes last in a <Markdown>'s rehypePlugins. Adds nothing in an ordinary build. */
export function noFilesPlugins() {
  return NO_FILES ? [() => (tree: unknown) => replaceInTree(tree as HastNode)] : [];
}

/** The same for HTML that is injected as a string. */
export function withoutMissingFiles(html: string): string {
  if (!NO_FILES || typeof DOMParser === "undefined") return html;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const a of body.querySelectorAll("a[href]")) {
    a.setAttribute("href", getDocumentLinkUrl(a.getAttribute("href")!));
  }
  for (const img of body.querySelectorAll("img")) {
    if (isMissingFile(img.getAttribute("src"))) img.replaceWith(missingText("photo"));
  }
  return body.innerHTML;
}
