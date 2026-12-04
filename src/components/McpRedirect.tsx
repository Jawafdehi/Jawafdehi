import { Navigate, useLocation } from "react-router-dom";

import { mcpRedirectTarget } from "@/lib/ai-platforms";

/**
 * /mcp, reached inside the app: the "connect your AI" page moved to /ai. The
 * edge answers the same URL with a 302 (see worker.ts), query string kept.
 */
export function McpRedirect() {
  const { search } = useLocation();
  return <Navigate to={mcpRedirectTarget(search)} replace />;
}
