// Every Engineering article, statically imported, for the server build and
// tests only. The client must never import this module: see ./bodies.tsx.
import type { ComponentType } from "react";

import { EngineeringMarkdown } from "./EngineeringMarkdown";

const sources = import.meta.glob<string>("./*.md", { query: "?raw", import: "default", eager: true });

export const EAGER_ENGINEERING_BODIES: Record<string, ComponentType> = Object.fromEntries(
  Object.entries(sources).map(([key, source]) => {
    const Body = () => <EngineeringMarkdown source={source} />;
    return [key, Body];
  }),
);
