#!/usr/bin/env python3
"""Writes apk/app-manifest.json for the app's self-update - always with stable=false.

Deliberately there is no way to make this script write stable=true. Publishing a
build to phones is a separate, deliberate act: after the web build is verified,
edit that one word in the file and upload it.

    python3 publish_manifest.py <dist-dir> <out.json> --seq N
    python3 publish_manifest.py --check <dist-dir> <manifest.json>

--seq must be bigger than the seq of the manifest already on the site: the app
ignores anything that is not newer than what it has, so a mistake here means
phones simply do not update.
"""
import hashlib, json, os, re, sys

MUTABLE = ("index.html", "assets/", "tex/", "ads/", "logo.png")


def wanted(rel):
    return any(rel == m or rel.startswith(m) for m in MUTABLE)


def build_id(dist):
    html = open(os.path.join(dist, "index.html"), encoding="utf-8").read()
    m = re.search(r"assets/index-([A-Za-z0-9_-]+)\.js", html)
    if not m:
        raise SystemExit("no bundle reference in index.html")
    return m.group(1)


def scan(dist):
    out = []
    for base, _dirs, names in os.walk(dist):
        for n in names:
            full = os.path.join(base, n)
            rel = os.path.relpath(full, dist).replace(os.sep, "/")
            if not wanted(rel):
                continue
            data = open(full, "rb").read()
            out.append({"p": "/" + rel, "s": len(data), "h": hashlib.sha256(data).hexdigest()})
    out.sort(key=lambda f: f["p"])
    return out


def main():
    args = sys.argv[1:]
    if args and args[0] == "--check":
        dist, manifest_path = args[1], args[2]
        m = json.load(open(manifest_path, encoding="utf-8"))
        if m["buildId"] != build_id(dist):
            raise SystemExit("MISMATCH: manifest buildId %s, dist is %s" % (m["buildId"], build_id(dist)))
        have = {f["p"]: f["h"] for f in scan(dist)}
        listed = {f["p"]: f["h"] for f in m["files"]}
        if have != listed:
            only_disk = set(have) - set(listed)
            only_manifest = set(listed) - set(have)
            changed = {p for p in set(have) & set(listed) if have[p] != listed[p]}
            raise SystemExit("MISMATCH: extra on disk %s, missing on disk %s, changed %s"
                             % (sorted(only_disk), sorted(only_manifest), sorted(changed)))
        print("OK: manifest matches the build (buildId %s, seq %s, %d files)"
              % (m["buildId"], m.get("seq"), len(listed)))
        return

    if len(args) < 2 or "--seq" not in args:
        raise SystemExit(__doc__)
    dist, out = args[0], args[1]
    seq = int(args[args.index("--seq") + 1])
    files = scan(dist)
    manifest = {
        "buildId": build_id(dist),
        "seq": seq,
        "stable": False,
        "files": files,
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
    total = sum(f["s"] for f in files)
    print("wrote %s: buildId %s, seq %d, stable=false, %d files, %.2f MB"
          % (out, manifest["buildId"], seq, len(files), total / 1048576.0))
    print("nothing reaches phones until stable is set to true in that file by hand.")


if __name__ == "__main__":
    main()
