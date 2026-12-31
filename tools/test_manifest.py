#!/usr/bin/env python3
"""Checks the approval rule in publish_manifest.py. Run: python3 tools/test_manifest.py

Builds a throwaway dist, runs the real script over it with different approval
files, and asserts what the manifest says. No network, no repository needed.
"""
import json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "publish_manifest.py")
failures = 0


def check(what, ok, detail=""):
    global failures
    if ok:
        print("  ok   " + what)
    else:
        failures += 1
        print("  FAIL " + what + ("  (" + detail + ")" if detail else ""))


def make_dist(root):
    os.makedirs(os.path.join(root, "assets"), exist_ok=True)
    open(os.path.join(root, "index.html"), "w").write('<script src="assets/index-TESTBUILD.js"></script>')
    open(os.path.join(root, "assets/index-TESTBUILD.js"), "w").write("bundle")
    open(os.path.join(root, "logo.png"), "w").write("logo")
    return root


def run(dist, out, seq, approved=None):
    cmd = [sys.executable, SCRIPT, dist, out, "--seq", str(seq)]
    if approved is not None:
        cmd += ["--approved-file", approved]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("script failed: " + r.stderr)
    return json.load(open(out, encoding="utf-8"))


def main():
    tmp = tempfile.mkdtemp(prefix="kta-manifest-test-")
    try:
        dist = make_dist(os.path.join(tmp, "dist"))
        out = os.path.join(tmp, "app-manifest.json")

        m = run(dist, out, 1)
        check("no approval given -> stable false", m["stable"] is False, str(m["stable"]))
        check("buildId comes from the build", m["buildId"] == "TESTBUILD", m["buildId"])
        check("seq is written as given", m["seq"] == 1, str(m["seq"]))

        approved = os.path.join(tmp, "approved.json")
        json.dump({"buildId": "TESTBUILD"}, open(approved, "w"))
        m = run(dist, out, 2, approved)
        check("approval naming this build -> stable true", m["stable"] is True, str(m["stable"]))

        json.dump({"buildId": "AN-OLDER-BUILD"}, open(approved, "w"))
        m = run(dist, out, 3, approved)
        check("stale approval naming an older build -> stable false", m["stable"] is False, str(m["stable"]))

        json.dump({"buildId": ""}, open(approved, "w"))
        m = run(dist, out, 4, approved)
        check("empty approval -> stable false", m["stable"] is False, str(m["stable"]))

        open(approved, "w").write("this is not json")
        m = run(dist, out, 5, approved)
        check("unreadable approval file -> stable false", m["stable"] is False, str(m["stable"]))

        m = run(dist, out, 6, os.path.join(tmp, "no-such-file.json"))
        check("missing approval file -> stable false", m["stable"] is False, str(m["stable"]))

        json.dump({"buildId": "TESTBUILD"}, open(approved, "w"))
        m = run(dist, out, 7, approved)
        check("a later build with the old approval still matches only if the id matches", m["stable"] is True, str(m["stable"]))
        open(os.path.join(dist, "assets/index-NEXTBUILD.js"), "w").write("bundle 2")
        open(os.path.join(dist, "index.html"), "w").write('<script src="assets/index-NEXTBUILD.js"></script>')
        m = run(dist, out, 8, approved)
        check("after a new build, the old approval no longer applies", m["stable"] is False, str(m["stable"]))
        check("and the manifest names the new build", m["buildId"] == "NEXTBUILD", m["buildId"])

        r = subprocess.run([sys.executable, SCRIPT, "--check", dist, out], capture_output=True, text=True)
        check("--check accepts a manifest that matches the build", r.returncode == 0, r.stderr.strip())

        open(os.path.join(dist, "logo.png"), "w").write("logo changed")
        r = subprocess.run([sys.executable, SCRIPT, "--check", dist, out], capture_output=True, text=True)
        check("--check rejects a manifest that no longer matches the build", r.returncode != 0, "it passed")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("ALL PASS" if failures == 0 else ("%d FAILURES" % failures))
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
