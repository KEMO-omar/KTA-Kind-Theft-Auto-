#!/usr/bin/env python3
"""Writes apk/app-manifest.json for the app's self-update.

Nothing here can approve a build on its own. A build goes to phones only when
release/approved-build.json in the repository names that exact buildId; this
script compares the two and writes stable=true only when they are identical.
Because the approval names a build, it cannot leak forward to a later one.

    python3 publish_manifest.py <dist-dir> <out.json> --seq N [--approved-file PATH]
    python3 publish_manifest.py --check <dist-dir> <manifest.json>

--seq must be bigger than the seq of the manifest already on the site: the app
ignores anything that is not newer than what it has, so a mistake there means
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


def approved_build_id(path):
    """The buildId a human approved, or None. Anything unreadable approves nothing."""
    if not path:
        return None
    try:
        data = json.load(open(path, encoding="utf-8"))
        value = data.get("buildId")
        return value if isinstance(value, str) and value else None
    except Exception:
        return None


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
    approved_path = args[args.index("--approved-file") + 1] if "--approved-file" in args else None
    files = scan(dist)
    this_build = build_id(dist)
    approved = approved_build_id(approved_path)
    stable = approved is not None and approved == this_build
    manifest = {
        "buildId": this_build,
        "seq": seq,
        "stable": stable,
        "files": files,
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
    total = sum(f["s"] for f in files)
    print("wrote %s: buildId %s, seq %d, stable=%s, %d files, %.2f MB"
          % (out, this_build, seq, str(stable).lower(), len(files), total / 1048576.0))
    if stable:
        print("this build is approved in %s, so phones may take it." % approved_path)
    elif approved is None:
        print("no approval on file, so nothing reaches phones from this build.")
    else:
        print("the approval names %s, not this build, so nothing reaches phones from this build."
              % approved)


if __name__ == "__main__":
    main()
