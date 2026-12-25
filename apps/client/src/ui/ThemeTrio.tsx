import type { ReactNode } from "react";
import s from "./primitives.module.css";

export interface ThemeTrioProps {
  /** Include the Today `.f-room` pane beside Day and Night (plan #371). */
  room?: boolean;
  children: ReactNode;
}

/** Renders any `#/design` specimen in Day, Night, and optionally Room side by side. */
export function ThemeTrio({ room = true, children }: ThemeTrioProps) {
  return (
    <div className={s.trio} data-theme-trio>
      <div className={`${s.trioPane} f-day`} data-theme-specimen="day">
        <span className={s.trioLabel}>Day</span>
        {children}
      </div>
      <div className={`${s.trioPane} f-night`} data-theme-specimen="night">
        <span className={s.trioLabel}>Night</span>
        {children}
      </div>
      {room && (
        <div className={`${s.trioPane} ${s.trioRoom} f-room`} data-theme-specimen="room">
          <span className={s.trioLabel}>Room</span>
          {children}
        </div>
      )}
    </div>
  );
}
