/**
 * The check runners under `dev/` are bundled for node by esbuild; the app itself
 * is browser-only and ships no node typings, so the couple of builtins the checks
 * touch are declared here with the shape they are used in.
 */
declare module 'node:fs' {
  export function readFileSync(path: string): { buffer: ArrayBuffer; byteOffset: number; byteLength: number };
}
