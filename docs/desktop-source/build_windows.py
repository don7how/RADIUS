# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Compile the RADIUS launcher from the source checkout on Windows x64."""
import os
from pathlib import Path
import subprocess


def main():
    source = Path(__file__).with_name("Launcher.cs")
    root = source.parents[2]
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    output = root / "RADIUS.exe"
    if output.exists():
        raise FileExistsError(output)
    subprocess.run([
        str(compiler), "/nologo", "/target:winexe", "/platform:x64",
        "/optimize+", "/utf8output", "/codepage:65001",
        "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll",
        f"/out:{output}", str(source),
    ], check=True)
    print(output)


if __name__ == "__main__":
    main()
