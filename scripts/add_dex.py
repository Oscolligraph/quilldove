#!/usr/bin/env python3
"""Append classes.dex produced by d8 to the resource APK built by aapt2."""
import sys
import zipfile


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: add_dex.py <base.apk> <classes.dex>", file=sys.stderr)
        return 2
    apk_path, dex_path = sys.argv[1], sys.argv[2]
    with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED) as zf:
        if "classes.dex" in zf.namelist():
            print("classes.dex already present in base APK", file=sys.stderr)
            return 1
        zf.write(dex_path, "classes.dex")
    print("classes.dex added to", apk_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
