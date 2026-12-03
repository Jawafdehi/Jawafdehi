// The ONE lazy entry for every /consultations route. The main bundle is at its
// budget (scripts/bundle-budget.mjs), and each lazy() in routes.tsx costs the entry
// chunk a preload list of its own, so the four pages share this boundary.
import ConsultationAnalysis from "./ConsultationAnalysis";
import ConsultationCallback from "./ConsultationCallback";
import ConsultationDetail from "./ConsultationDetail";
import ConsultationIssues from "./ConsultationIssues";
import Consultations from "./Consultations";

export default function ConsultationsPage({
  view,
}: Readonly<{ view: "list" | "detail" | "analysis" | "issues" | "callback" }>) {
  if (view === "callback") return <ConsultationCallback />;
  if (view === "detail") return <ConsultationDetail />;
  if (view === "analysis") return <ConsultationAnalysis />;
  if (view === "issues") return <ConsultationIssues />;
  return <Consultations />;
}
