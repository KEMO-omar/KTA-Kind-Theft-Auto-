# Real texture drop-in folder

Every surface in the game is generated procedurally in `src/game/textures.ts`.
This folder lets real photo textures replace the generated ones without touching
materials: put a file here, then point `FILE_TEXTURES` in `src/game/textures.ts`
at it (the commented lines show the names).

Rules:

- Seamless, tileable, power-of-two sizes (512 or 1024). Keep files small
  (under ~400 KB) so phones load them fast.
- The procedural canvas stays as the placeholder and the fallback: if the file
  is missing or fails to load, the game keeps the generated texture.
- Record the source and licence for every file you add, next to the file.
