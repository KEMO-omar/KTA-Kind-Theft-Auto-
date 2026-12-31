/**
 * The dev checks are bundled by esbuild and run in node, but this project does
 * not ship @types/node, so tsc --noEmit would reject the two builtins they use.
 * These declarations cover only what the checks touch. Types only: nothing here
 * reaches a bundle, because .d.ts files are erased.
 */
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}

declare const process: { cwd(): string };
