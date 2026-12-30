# KTA corniche - building class set, version 1.0.0

Eight GLB buildings: three facade classes at two heights each. Six plain, and the
rich class again with a projecting front bay, which is the variant that ships.

## Read this first: the colour is in the vertices

Every material in these files is a single flat white (`baseColorFactor` 1, 1, 1, 1),
metallic 0, with no texture and no base-colour map. All of the colour is per-vertex
data in `COLOR_0`, and every mesh carries it.

If the importer does not apply `COLOR_0`, the buildings will arrive white. Nothing
else in the file carries the colour, so this is the one setting that has to be right
on your side.

## What each class is

- **poor** - a building that grew over twenty years. Floors added later, so the
  render colours disagree storey to storey; patchy render with brick showing
  through; the top floor left as bare grey block; rebar stubs on the slab edge;
  laundry, a dish, a water drum on the roof; the smallest openings of the three.
- **middle** - two wall colours with one clean line where they meet, standard
  openings, iron balconies, a plain roof.
- **rich** - one wall colour with a moulding line, the largest openings, a
  projecting front bay with recessed reveals, a green street gate, a glass
  balcony, a pergola and planters on the roof.

`class-study-rich-bay-*` is the shipped rich building. `class-study-rich-*`
(no bay) is the fallback, kept because it was built and accepted.

## Conventions (same as the six accepted corniche buildings)

- Metres, scale 1.0, up +Y, front +Z, origin horizontally centred on the
  footprint, mesh bottom at Y = 0.
- One material per mesh, flat vertex colours, no textures, no baked lighting,
  no outline shells, no collision geometry in the GLB. Colliders are in the
  JSON sidecar, one box for the mass plus one for the bay where there is one.
- Three LODs as named nodes in one file: `lod0-full` (0-45 m), `lod1-medium`
  (45-150 m, about 15 to 20 percent of LOD0), `lod2-far` (150 m and beyond, a
  wall-colour box).
- Ground floor 4.00 m, upper storeys 3.05 m, parapet 0.55 m. Three storeys:
  roof 10.10, parapet 10.65. Five storeys: roof 16.20, parapet 16.75.
- Footprint 12.0 x 9.0 m at both heights. Front projection past the wall line is
  in each sidecar under `dimensions.projections` (balcony 1.33 m; the bay itself
  reaches 0.70 m, so it does not change the overall depth).
- Glass panes are separate nodes named `window_<face>_l<floor>_<nn>` and
  `shopglass_<face>_<nn>`, so the night system can light them per pane. Daytime
  colour variants belong on walls and frames, never on glass.

## Counts and budget

| building | class | floors | variant | LOD0 | LOD1 | LOD2 | ships | wall height | total height |
|---|---|---|---|---|---|---|---|---|---|
| class-study-poor-3f | poor | 3 | plain | 3358 | 678 | 12 | yes | 10.65 | 13.30 |
| class-study-poor-5f | poor | 5 | plain | 5538 | 946 | 12 | yes | 16.75 | 19.40 |
| class-study-middle-3f | middle | 3 | plain | 3136 | 678 | 12 | yes | 10.65 | 13.30 |
| class-study-middle-5f | middle | 5 | plain | 5292 | 946 | 12 | yes | 16.75 | 19.40 |
| class-study-rich-3f | rich | 3 | plain | 3404 | 678 | 12 | fallback | 10.65 | 13.41 |
| class-study-rich-5f | rich | 5 | plain | 5574 | 946 | 12 | fallback | 16.75 | 19.51 |
| class-study-rich-bay-3f | rich | 3 | bay | 3214 | 542 | 12 | yes | 10.65 | 13.41 |
| class-study-rich-bay-5f | rich | 5 | bay | 5246 | 742 | 12 | yes | 16.75 | 19.51 |

LOD0 budget is 6,000 triangles for the set. The shipped `rich-bay` carries a
higher budget of 6,500, because it is the one that will get adjusted most; it
currently sits at 3,214 (three floors) and 5,246 (five floors), so there is room
in it without touching the gate.

Every file was re-parsed after export and checked for winding, unit normals,
footprint, collider fit and sidecar counts.

## Files

- `class-study-<class>-<floors>f.glb` and `.json` - one building each, eight of each.
- `class-set-index.json` - the same facts in machine-readable form, one entry
  per building, including per-building LOD0 budget.

Version 1.0.0, in the GLB `extras` and in each sidecar.
