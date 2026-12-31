"""Texture-space bake for the KTA cast models.

The seven named cast models each ship one mesh, one material and one atlas, so
there is nothing to merge and nothing to re-model. What they lack is finish: the
face in the atlas is a few dozen pixels of smeared skin, and every feature the
eye looks for (eyes, brows, a nose, a mouth) is either missing or blurred into a
stain. This script re-bakes the head region of each atlas at the texture's own
resolution, painting a face in *3D space* and projecting it back through each
triangle's UVs. Painting in 3D means the result lines up with the geometry
whatever the UV layout looks like, and it is limited to texels that are skin, so
hair, hats, glasses frames and clothing are left exactly as delivered.
"""
from __future__ import annotations

import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67, path
    offset = 12
    gltf, binary = None, None
    while offset < len(data):
        chunk_len, chunk_type = struct.unpack("<II", data[offset : offset + 8])
        chunk = data[offset + 8 : offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:
            gltf = json.loads(chunk)
        elif chunk_type == 0x004E4942:
            binary = chunk
        offset += 8 + chunk_len
    return gltf, binary


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    view = gltf["bufferViews"][acc["bufferView"]]
    base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ncomp = COMPONENTS[acc["type"]]
    dtype = DTYPES[acc["componentType"]]
    isize = np.dtype(dtype).itemsize
    stride = view.get("byteStride") or ncomp * isize
    raw = np.frombuffer(binary, dtype=np.uint8, count=acc["count"] * stride, offset=base).reshape(acc["count"], stride)
    out = np.zeros((acc["count"], ncomp), dtype=np.float64)
    for c in range(ncomp):
        out[:, c] = raw[:, c * isize : (c + 1) * isize].copy().view(dtype).reshape(-1)
    return out


def image_bytes(gltf, binary, index):
    image = gltf["images"][index]
    view = gltf["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return binary[start : start + view["byteLength"]]


class CastModel:
    def __init__(self, path):
        self.gltf, self.binary = read_glb(path)
        prim = self.gltf["meshes"][0]["primitives"][0]
        attrs = prim["attributes"]
        self.pos = accessor(self.gltf, self.binary, attrs["POSITION"])
        self.nrm = accessor(self.gltf, self.binary, attrs["NORMAL"])
        self.uv = accessor(self.gltf, self.binary, attrs["TEXCOORD_0"])
        self.joints = accessor(self.gltf, self.binary, attrs["JOINTS_0"]).astype(np.int64)
        self.weights = accessor(self.gltf, self.binary, attrs["WEIGHTS_0"])
        self.index = accessor(self.gltf, self.binary, prim["indices"]).astype(np.int64).ravel()
        skin = self.gltf["skins"][0]
        self.joint_names = [self.gltf["nodes"][n].get("name", "") for n in skin["joints"]]
        dominant = self.joints[np.arange(len(self.pos)), self.weights.argmax(1)]
        self.dominant = dominant
        self.part_of_vertex = np.array(
            [self.joint_names[d] if d < len(self.joint_names) else "" for d in dominant], dtype=object
        )
        self.atlas = Image.open(__import__("io").BytesIO(image_bytes(self.gltf, self.binary, 0))).convert("RGB")
        self.tri_part = self.part_of_vertex[self.index].reshape(-1, 3)


def skin_mask(rgb: np.ndarray) -> np.ndarray:
    """True where a texel reads as bare skin: warm, mid-value, low blue."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    warm = (r > b + 18) & (g > b) & (r > 55)
    return warm & (sat > 0.14) & (sat < 0.72) & (mx > 60) & (mx < 245)


def lens_mask(rgb: np.ndarray) -> np.ndarray:
    """Glasses lenses: pale, near-neutral or cool, and never skin.

    The delivered lenses are a mid grey, some of them slightly blue (abqarino's
    reads 117,128,146), so a strict "neutral" test misses them; the frame around
    them is dark and the skin is warm, and both stay out.
    """
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    pale = (mx > 95) & (mx < 240) & (sat < 0.32) & (b > r - 26) & (np.abs(r - g) < 40)
    return pale & ~skin_mask(rgb)


def rasterize(model: CastModel, size: int):
    """UV-space G-buffer: 3D position, normal and joint per texel."""
    pos = np.zeros((size, size, 3), dtype=np.float32)
    nrm = np.zeros((size, size, 3), dtype=np.float32)
    part = np.full((size, size), -1, dtype=np.int16)
    cover = np.zeros((size, size), dtype=bool)
    joint_ids = {name: i for i, name in enumerate(model.joint_names)}
    uv = model.uv * size
    idx = model.index.reshape(-1, 3)
    for tri in idx:
        a, b, c = uv[tri[0]], uv[tri[1]], uv[tri[2]]
        x0 = max(int(math.floor(min(a[0], b[0], c[0]))), 0)
        x1 = min(int(math.ceil(max(a[0], b[0], c[0]))), size - 1)
        y0 = max(int(math.floor(min(a[1], b[1], c[1]))), 0)
        y1 = min(int(math.ceil(max(a[1], b[1], c[1]))), size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1) + 0.5
        ys = np.arange(y0, y1 + 1) + 0.5
        gx, gy = np.meshgrid(xs, ys)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        w0 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        w1 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not inside.any():
            continue
        sub = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        p = (
            w0[..., None] * model.pos[tri[0]]
            + w1[..., None] * model.pos[tri[1]]
            + w2[..., None] * model.pos[tri[2]]
        )
        n = (
            w0[..., None] * model.nrm[tri[0]]
            + w1[..., None] * model.nrm[tri[1]]
            + w2[..., None] * model.nrm[tri[2]]
        )
        pos[sub][inside] = p[inside]
        nrm[sub][inside] = n[inside]
        cover[sub] |= inside
        name = model.part_of_vertex[tri[0]]
        part[sub][inside] = joint_ids.get(name, -1)
    return pos, nrm, part, cover
