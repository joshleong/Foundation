/** A thread of Foundation's own T3 beside a town, full screen: T3's page at that thread, where the side menu's list would open it on the grid. */
import { lazy, Suspense } from "react";
import type { CodeSession } from "@foundation/protocol";

// the tools pane brings the town's own code with it: fetched when a thread is opened
const T3Tool = lazy(() => import("../shell/Tools").then((m) => ({ default: m.T3Tool })));
export const T3Beside = ({ s, onClose }: { s: CodeSession; onClose: () => void }) => (
  <Suspense fallback={null}>
    <T3Tool shown thread={{ id: s.id, title: s.title, onClose }} />
  </Suspense>
);
