import { useState } from "react";
import { Button, IconButton, Select, ThemeTrio } from "../ui";
import s from "../ui/primitives.module.css";

const MODE_OPTIONS = [
  { value: "grid", label: "Grid" },
  { value: "flow", label: "Flow" },
  { value: "free", label: "Free" },
] as const;

/** Specimen for the CSS-Module UI primitives rendered in Day, Night, and Room at once (#371, #373). */
export function PrimitivesDemo() {
  const [mode, setMode] = useState<"grid" | "flow" | "free">("grid");
  const [pinned, setPinned] = useState(false);

  return (
    <ThemeTrio>
      <div className={s.trioRow}>
        <Button variant="accent">Save</Button>
        <Button variant="primary">Open</Button>
        <Button variant="quiet">Cancel</Button>
        <Button variant="agent">Ask</Button>
        <Button variant="danger">Remove</Button>
      </div>
      <div className={s.trioRow}>
        <IconButton label="Pin" active={pinned} onClick={() => setPinned((p) => !p)}>
          ◎
        </IconButton>
        <IconButton label="More" size="md">
          ⋯
        </IconButton>
        <Select label="Section mode" value={mode} options={MODE_OPTIONS} onChange={setMode} />
      </div>
    </ThemeTrio>
  );
}
