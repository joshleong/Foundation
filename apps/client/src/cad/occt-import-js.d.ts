// occt-import-js ships no types; occt.ts narrows what it returns.
declare module "occt-import-js" {
  const init: (options?: { locateFile?: (file: string) => string }) => Promise<unknown>;
  export default init;
}
