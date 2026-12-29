/**
 * Typing a table row by row, as every spreadsheet does: Tab carries on along the row, and Enter then starts the next
 * row under the cell the run began in. A run lasts only while each Tab leaves from where the last one landed, so
 * picking another cell ends it with nothing to clear.
 */
export interface TabRun {
  row: number;
  /** the column the run began in */
  from: number;
  /** the column its last Tab landed in */
  at: number;
}

const running = (run: TabRun | null, c: number, r: number) => run !== null && run.row === r && run.at === c;

/** the run after a Tab (or Shift+Tab) from (c, r) to column `to`; back past where it began, it begins there */
export function tabbed(run: TabRun | null, c: number, r: number, to: number): TabRun {
  return { row: r, from: Math.min(running(run, c, r) ? run!.from : c, to), at: to };
}

/** the column Enter goes to, from (c, r) */
export const enterCol = (run: TabRun | null, c: number, r: number): number => (running(run, c, r) ? run!.from : c);
