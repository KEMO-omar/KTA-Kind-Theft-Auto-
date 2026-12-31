# The dark band across abqarino, rafai and baqal: what is established

Status: cause narrowed, not fixed. Nothing here is a guess that was not measured.

## Tests run, same camera, same pose (view=face, pose=idle)

| frame | flags | band |
| --- | --- | --- |
| diag_a | detail=0 (delivered atlas, no pass) | present |
| diag_b | detail=0&shadows=0 | present, identical to diag_a |
| diag_c | detail=0&flat=1 (material map set to null) | absent |
| diag_d | detail=0&flat=1&shadows=0 | absent |

So: it is not a cast shadow (b rules it out) and it is not geometry or vertex colour
(c and d keep the geometry and the vertex colours and the band goes). The band is
carried by the delivered atlas texture. This corrects an earlier claim in the
reverse direction: removing the map removes the band, which proves it is the map.

The near-black texels that carry it measure (39, 38, 39), value < 58, on the front
of the head. Vertex colours are all white (COLOR_0 is 255 across every band), so
vertex colour cannot be the cause.

## Two changes made, neither of which moved the band

1. `keep_dark` in tools/bake_faces.py used to keep every near-black texel above the
   eye line as "frame or hair". It now keeps only near-black that is part of the
   dark structure touching a lens (`grow_into(dark & dilate(lens, 4), dark, 40)`),
   so a separate dark island on the brow can be repainted.
2. The face zone now runs up to the measured hairline instead of a fixed
   `eye_y + 0.11 * height`, so a forehead stain under the hairline is inside it.

Both are in and the rendered face is unchanged, so the band's texels are neither
"near-black above the eye line" nor "above the old forehead line". The debug bake
(`python3 tools/bake_faces.py --only abqarino --debug`) paints the patch green and
zone-but-not-patch blue; the band stays dark in that render, i.e. it is not in the
patch. Run that debug frame first next time.

## Next experiment, in order of cost

1. Debug bake on rafai and baqal (not just abqarino) to see whether the band texels
   fall inside the zone at all, and if so which exclusion keeps them.
2. Paint the entire head (every head texel, not just the face zone) a flat mid-skin
   tone and render. If the band survives that, it is not texture in the head's UV
   islands and the texture hypothesis needs revisiting against the flat test.
3. Read the delivered 512 atlas around the brow islands directly and dump the
   island outlines; the band may be a UV island whose texels are the atlas's black
   background, which would make it a UV bleed rather than a painted stain.

Remember: the harness must run through /workspace/batch.sh, and `pkill -f 'vite --port 3000'`
inside a command whose own text contains that pattern kills the calling shell.
