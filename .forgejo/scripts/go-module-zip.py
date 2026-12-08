#!/usr/bin/env python3
"""Packs the Go relay as a module zip, the form a Go module proxy serves.

    go-module-zip.py <version> <output.zip>

Every entry is stored under `<module path>@<version>/`, as the module zip format requires. The
module path is read from packages/relay/go/go.mod. Entries get a fixed timestamp so the same source
always produces the same bytes.
"""

import pathlib
import re
import sys
import zipfile

SOURCE = pathlib.Path(__file__).resolve().parents[2] / "packages" / "relay" / "go"
SKIPPED_DIRECTORIES = {".git", "vendor"}


def main() -> None:
    version, output = sys.argv[1], sys.argv[2]
    module = re.search(r"^module\s+(\S+)", (SOURCE / "go.mod").read_text(), re.MULTILINE).group(1)
    prefix = f"{module}@{version}/"

    files = sorted(
        path
        for path in SOURCE.rglob("*")
        if path.is_file() and not SKIPPED_DIRECTORIES.intersection(path.relative_to(SOURCE).parts)
    )

    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            entry = zipfile.ZipInfo(prefix + path.relative_to(SOURCE).as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = 0o644 << 16
            archive.writestr(entry, path.read_bytes())

    print(f"{output}: {len(files)} files as {prefix}")


if __name__ == "__main__":
    main()
