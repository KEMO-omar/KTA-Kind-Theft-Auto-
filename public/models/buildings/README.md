# External GLB buildings

Drop building files here. `src/game/glbBuildings.ts` loads one by URL and places
it with the four things a hand-built block gets for free:

- scale: the model is scaled so its own bounding box is exactly the height asked for
- grounding: the bottom of the bounding box sits on the surface, not the file origin
- shadows: every mesh casts and receives
- collision: the footprint in metres is returned so the caller can register it

```ts
await placeGlbBuilding(
  { url: '/models/buildings/school.glb', x: -28, z: -92, height: 9, rotationY: Math.PI },
  scene,
  (collider) => buildings.push(collider),
);
```

Files are cached once and cloned per instance, so repeated buildings share
geometry and materials.
