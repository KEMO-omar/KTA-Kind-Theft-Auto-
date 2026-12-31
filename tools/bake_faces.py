"""Bake a finished face into each cast model's atlas.

Run:  python3 tools/bake_faces.py [--only abqarino,asila] [--preview]

For each model this writes public/models/atlas/<id>.jpg: the delivered atlas,
with the head re-baked. Painting happens in 3D, per texel, using the position and
normal the UV rasteriser recovers for that texel, so it lands correctly on a UV
layout that is split into hundreds of small islands.

What is repainted, and what is not:
  * the face patch is refilled with one clean skin tone, which is what removes the
    delivered blotches, the stained mouth and the smeared beard shadow;
  * eyes, brows, a nose and lips are drawn into that patch in 3D;
  * glasses frames and hair are near-black in the delivered atlas and are left
    exactly as they are, so a character keeps his frames;
  * glasses lenses are kept and the eyes are painted behind them;
  * everything outside the head, and the back and sides of the head, is untouched.
"""
from __future__ import annotations

import argparse
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cast_atlas import CastModel, rasterize, skin_mask, lens_mask

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = 2048
CAST = ["abqarino", "mostashar", "hag", "asila", "rafai", "tamer", "baqal", "shopowner"]


def blur(arr: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius))).astype(np.float32)


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    """Grow a boolean mask by `radius` texels."""
    img = Image.fromarray((mask * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.MaxFilter(2 * radius + 1))) > 127


def grow_into(mask: np.ndarray, allowed: np.ndarray, steps: int) -> np.ndarray:
    """Dilate `mask` `steps` times, but only through texels `allowed` is true on."""
    out = mask & allowed
    for _ in range(steps):
        nxt = dilate(out, 1) & allowed
        if nxt.sum() == out.sum():
            break
        out = nxt
    return out


def value(rgb: np.ndarray) -> np.ndarray:
    return rgb.max(-1)


def eye_centres(name, head, pos, nrm, base, hi, height, width):
    """Where the eyes go: the delivered lenses if they can be found, else proportions."""
    eye_band = (pos[..., 1] > hi[1] - 0.62 * height) & (pos[..., 1] < hi[1] - 0.26 * height)
    lens = head & lens_mask(base) & (nrm[..., 2] > 0.2) & eye_band & (np.abs(pos[..., 0]) < 0.45 * width)
    eye_x = 0.036
    eye_y = hi[1] - 0.42 * height
    found = 0
    if lens.sum() > 300:
        lx, ly = pos[lens][:, 0], pos[lens][:, 1]
        right = lx > 0
        if right.sum() > 120 and (~right).sum() > 120:
            ex = float((np.median(lx[right]) - np.median(lx[~right])) / 2)
            ey = float(np.median(ly))
            if 0.018 < ex < 0.055:
                eye_x, eye_y, found = ex, ey, int(lens.sum())
    return eye_x, eye_y, lens, found


EYE_OVERRIDE: dict[str, tuple[float, float]] = {}
GREY_BG = False
PROBE = False
DEBUG = False


def bake(name: str, preview: bool = False) -> dict:
    model = CastModel(os.path.join(ROOT, "public/models", f"{name}.glb"))
    source = model.atlas.size[0]
    # A 512 atlas gives the head a few thousand texels across a hundred tiny
    # islands, which cannot hold a face. The UV layout is unchanged, so baking at
    # 2048 gives the same islands sixteen times the texels.
    size = TARGET
    base = np.asarray(
        model.atlas.resize((size, size), Image.LANCZOS if size > source else Image.BOX)
    ).astype(np.float32)
    pos, nrm, part, cover = rasterize(model, size)
    if GREY_BG:
        # Diagnostic: texels no UV island covers are the atlas background. Paint
        # them mid-grey; anything that renders grey is UV bleed, not a stain.
        base[~cover] = np.array([128.0, 128.0, 128.0], dtype=np.float32)

    head_id = model.joint_names.index("head")
    head = cover & (part == head_id)
    if head.sum() < 200:
        raise SystemExit(f"{name}: no head texels")

    verts = model.pos[model.dominant == head_id]
    lo, hi = verts.min(0), verts.max(0)
    height = float(hi[1] - lo[1])
    width = float(hi[0] - lo[0])

    x = pos[..., 0]
    y = pos[..., 1]
    z = pos[..., 2]
    front = nrm[..., 2]

    eye_x, eye_y, lens, lens_texels = eye_centres(name, head, pos, nrm, base, hi, height, width)
    # Calibrated by eye on a face close-up where the detector's answer is off:
    # a cap over the brow, a head that reads wide, a pair of lenses merged with a
    # white collar in the atlas.
    override = EYE_OVERRIDE.get(name)
    if override:
        eye_x, eye_y = override
    mouth_y = eye_y - 0.155 * height
    nose_y = eye_y - 0.070 * height
    brow_y = eye_y + 0.036 * height
    chin_y = hi[1] - 0.90 * height
    forehead_y = eye_y + 0.11 * height
    # The delivered atlas carries a dark stain across the forehead just under the
    # hairline, and the face zone used to stop below it, so the stain survived the
    # pass and read as a band across the brow. Find the real hairline (the lowest
    # height where the front of the head goes mostly near-black) and paint up to it.
    dark_all = value(base) < 58
    front_head = head & (front > 0.08) & (np.abs(x) < 0.42 * width)
    hairline_y = None
    step = 0.004 * height
    yy = eye_y + 0.08 * height
    while yy < hi[1] - 0.02 * height:
        band = front_head & (y >= yy) & (y < yy + step)
        if band.sum() > 30 and dark_all[band].mean() > 0.5:
            hairline_y = yy
            break
        yy += step
    if hairline_y is not None and hairline_y > forehead_y:
        forehead_y = hairline_y - 0.006 * height

    skin = head & skin_mask(base)
    # The face patch is geometric, not skinned: the jaw of these models is partly
    # weighted to neck_01, so a joint test would leave the chin unpainted. A
    # texel belongs to the face if it is on the front of the head box, inside the
    # cheekbones, between the chin and the brow line.
    zone = cover & (front > 0.08) & (np.abs(x) < 0.42 * width) & (y > chin_y) & (y < forehead_y)
    # Bare skin, or skin in its own shadow: warm and dark, which is what the
    # delivered mouth and beard stains are. Cool cloth (a teal scarf, a navy
    # collar) and near-black hair or frames are not.
    warm_dark = (value(base) < 135) & (base[..., 0] > base[..., 1] + 6) & (base[..., 0] > base[..., 2] + 10)
    # Frames and hair are the delivered black, and they are all above the mouth:
    # a dark stain on the lower face is a stain, not a frame, so it is repainted.
    dark = value(base) < 58
    # The delivered atlas draws each frame as a thin near-black outline around its
    # lens, and it also carries a broad near-black stain across the brow, just
    # above the frames. A plain "near-black above the eyes is the frame" rule
    # therefore preserved that stain, which is exactly what it looked like: a dark
    # bar across the forehead the face pass never touched. So a near-black texel is
    # a frame only if it is part of the dark structure that touches a lens; the
    # brow stain is a separate island and gets repainted with the rest of the face.
    lens_texels = lens_mask(base)
    frame = grow_into(dark & dilate(lens_texels, 4), dark, 40)
    keep_dark = dark & (y > eye_y - 0.06 * height) & frame
    # `dark` below the eye line is a stain (the delivered mouth and beard shadow),
    # so it is repainted too; above the eyes only the frame survives.
    patch = zone & ~keep_dark & (skin_mask(base) | warm_dark | lens_mask(base) | dark)
    paint = patch

    tone = np.median(base[skin & patch], axis=0) if (skin & patch).sum() > 50 else np.median(base[skin], axis=0)
    # Hair and the cap sit outside the face zone: above the forehead line, or past
    # the cheekbones. Take the hair tone from there, not from the frames.
    hair_texels = head & dark & ((y > forehead_y) | (np.abs(x) > 0.42 * width))
    hair = np.median(base[hair_texels], axis=0) if hair_texels.sum() > 50 else tone * 0.18

    out = base.copy()
    if DEBUG:
        out[patch] = np.array([0, 220, 0], dtype=np.float32)
        out[zone & ~patch] = np.array([0, 0, 220], dtype=np.float32)
        out = np.clip(out, 0, 255)
        img = Image.fromarray(out.astype(np.uint8))
        img.save(os.path.join(ROOT, "public/models/atlas", f"{name}.jpg"), quality=92, subsampling=0)
        if preview:
            img.save(f"/downloads/kta/atlas_after_{name}.png")
        return {"name": name, "debug": True, "patch": int(patch.sum()), "zone": int(zone.sum())}

    # --- 1. One clean skin tone across the patch -----------------------------
    # A vertical gradient (forehead lit, jaw in shade) and a soft blur of the
    # delivered skin keep it from reading as a flat sticker.
    t = np.clip((y - chin_y) / max(forehead_y - chin_y, 1e-5), 0, 1)
    shade = 0.94 + 0.16 * t
    fill = tone[None, None, :] * shade[..., None]
    # keep a little of the delivered shading so the head still has its own look
    soft = blur(base, size / 512)
    fill = fill * 0.90 + soft * 0.10
    out[paint] = fill[paint]

    # cheek warmth, jaw shade
    cheek = paint & (np.abs(x) > 0.18 * width) & (y < eye_y - 0.03 * height) & (y > chin_y)
    out[cheek] = out[cheek] * 0.94 + np.array([188, 96, 78]) * 0.06
    jaw = paint & (y < mouth_y - 0.045 * height)
    out[jaw] = out[jaw] * 0.94

    # --- 2. Eyes -------------------------------------------------------------
    rx, ry = 0.0165, 0.0100
    for side in (-1, 1):
        cx = side * eye_x
        ex = (x - cx) / rx
        ey = (y - eye_y) / ry
        e = ex * ex + ey * ey
        # socket: a soft shadow around the eye opening
        socket = paint & (e < 2.6)
        out[socket] = out[socket] * (0.80 + 0.20 * np.clip((2.6 - e[socket]) / 1.6, 0, 1)[:, None])
        white = paint & (e < 1.0)
        if white.any():
            # sclera: warm off-white, darker into the corners
            corner = np.clip(1.0 - e[white], 0, 1)
            out[white] = np.array([196, 186, 176], dtype=np.float32) * (
                0.84 + 0.16 * corner[:, None]
            )
        ir = ((x - cx) / 0.0088) ** 2 + ((y - eye_y) / 0.0082) ** 2
        iris = paint & (ir < 1.0)
        if iris.any():
            out[iris] = np.array([92, 58, 36], dtype=np.float32) * (
                0.55 + 0.45 * np.clip(1 - ir[iris], 0, 1)[:, None]
            )
        pupil = paint & (ir < 0.26)
        out[pupil] = np.array([12, 10, 9], dtype=np.float32)
        # catchlight, up and outwards
        gl = paint & (((x - (cx + side * 0.0026)) / 0.0026) ** 2 + ((y - (eye_y + 0.0028)) / 0.0026) ** 2 < 1)
        out[gl] = np.array([250, 248, 244], dtype=np.float32)
        # upper lid: the eye is not a full oval, the lid covers its top
        lid = paint & (e < 1.0) & (y > eye_y + 0.45 * ry)
        out[lid] = out[lid] * 0.55 + np.array([70, 44, 34]) * 0.45
        # lash line along the lid edge
        lash = paint & (e > 0.9) & (e < 1.35) & (y > eye_y + 0.2 * ry)
        out[lash] = out[lash] * 0.55
        # lid shadow: the brow bone shades the eye from above
        lidshadow = paint & (e >= 1.0) & (e < 3.4) & (y > eye_y)
        if lidshadow.any():
            f = np.clip(1 - (e[lidshadow] - 1.0) / 2.4, 0, 1)
            out[lidshadow] = out[lidshadow] * (1 - 0.22 * f[:, None])

        # --- 3. Brow ---------------------------------------------------------
        bx = np.abs(x - cx)
        arc = brow_y + 0.004 * np.sin(np.clip((x - cx) / 0.03, -1, 1) * 2.2)
        thick = 0.0062 * np.clip(1 - (bx / 0.034) ** 2, 0, 1) + 0.0016
        brow = paint & (bx < 0.034) & (np.abs(y - arc) < thick)
        if brow.any():
            w = np.clip(1 - bx[brow] / 0.036, 0, 1)
            out[brow] = out[brow] * (1 - 0.80 * w[:, None]) + hair * (0.80 * w[:, None])

    # --- 4. Nose -------------------------------------------------------------
    nx = np.abs(x)
    bridge = paint & (nx < 0.011) & (y < eye_y) & (y > nose_y)
    out[bridge] = np.clip(out[bridge] * 1.06, 0, 255)
    noside = paint & (nx > 0.011) & (nx < 0.024) & (y < eye_y + 0.01) & (y > nose_y)
    out[noside] = out[noside] * 0.92
    nostril = paint & (nx < 0.017) & (y < nose_y + 0.004) & (y > nose_y - 0.008)
    out[nostril] = out[nostril] * 0.72
    under = paint & (nx < 0.020) & (y <= nose_y - 0.008) & (y > nose_y - 0.016)
    out[under] = out[under] * 0.90

    # --- 5. Mouth ------------------------------------------------------------
    lip_w, lip_h = 0.0255, 0.0080
    mx = x / lip_w
    my = (y - mouth_y) / lip_h
    lips = paint & (mx * mx + my * my < 1.0)
    if lips.any():
        lip = tone * np.array([0.58, 0.33, 0.31])
        out[lips] = out[lips] * 0.30 + lip * 0.70
    seam = paint & (np.abs(y - mouth_y) < 0.0016) & (np.abs(x) < lip_w * 0.94)
    out[seam] = out[seam] * 0.40 + np.array([54, 30, 26]) * 0.60
    lower = paint & (np.abs(x) < lip_w * 0.75) & (y < mouth_y - 0.0085) & (y > mouth_y - 0.0115)
    out[lower] = np.clip(out[lower] * 1.05, 0, 255)
    shadow = paint & (np.abs(x) < lip_w * 0.85) & (y < mouth_y - 0.0115) & (y > mouth_y - 0.020)
    out[shadow] = out[shadow] * 0.92

    # --- 6. Sides of the head darker than the face ---------------------------
    side = skin & (np.abs(front) < 0.30) & (y > chin_y)
    out[side] = out[side] * 0.86

    # --- 6b. The frame, lifted off pure black --------------------------------
    # The delivered frames are 39,38,39. Around these faces that reads as a solid
    # black bar across the brow rather than as a pair of glasses, and it is the
    # band that has been reported on abqarino, rafai and baqal. The band is not a
    # stain on the face and not a shadow: the probe pass paints exactly these
    # texels magenta and the band turns magenta with them. So the fix is to lift
    # the frame's tone, not to paint over it - the glasses stay, the bar stops
    # reading as a bar.
    # The frame's own tone was tried here: lifting the band's texels from 39 to
    # about 104 changed nothing in the render, because the strip is lit almost
    # edge-on and its shading, not its colour, is what makes it black. Left out
    # deliberately - see proof/NOTES-cast-band.md.

    # --- 7. Keep the glass in front of the eyes ------------------------------
    glass = head & lens & (front > 0.08)
    if glass.any():
        out[glass] = out[glass] * 0.86 + np.array([172, 190, 204]) * 0.14

    if PROBE:
        # Diagnostic: mark every covered near-black texel in the brow band, whatever
        # part or zone it belongs to, so the render says which texels draw the band.
        probe = (
            cover
            & dark
            & (np.abs(x) < 0.45 * width)
            & (y > eye_y - 0.02 * height)
            & (y < eye_y + 0.09 * height)
            & (front > -0.2)
        )
        out[probe] = np.array([255, 0, 255], dtype=np.float32)
        print(f"  probe texels {int(probe.sum())}")
    out = np.clip(out, 0, 255)
    os.makedirs(os.path.join(ROOT, "public/models/atlas"), exist_ok=True)
    img = Image.fromarray(out.astype(np.uint8))
    out_path = os.path.join(ROOT, "public/models/atlas", f"{name}.jpg")
    img.save(out_path, quality=92, subsampling=0)
    if preview:
        img.save(f"/downloads/kta/atlas_after_{name}.png")
    return {
        "name": name,
        "source": source,
        "head_texels": int(head.sum()),
        "patch_texels": int(paint.sum()),
        "lens_texels": lens_texels,
        "eye_x": round(eye_x, 3),
        "eye_y": round(eye_y, 3),
        "kb": round(os.path.getsize(out_path) / 1024),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--debug", action="store_true")
    ap.add_argument("--grey-bg", action="store_true")
    ap.add_argument("--probe", action="store_true")
    args = ap.parse_args()
    global DEBUG
    DEBUG = args.debug
    global GREY_BG
    GREY_BG = args.grey_bg
    global PROBE
    PROBE = args.probe
    names = [n for n in args.only.split(",") if n] or CAST
    for name in names:
        print(bake(name, args.preview))


if __name__ == "__main__":
    main()
