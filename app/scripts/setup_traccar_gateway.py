"""Install the verified, portable Traccar receiver without registering a Windows service."""
import argparse
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import requests

ROOT = Path(__file__).resolve().parents[1]
VERSION = '6.17.0'
URL = f'https://github.com/traccar/traccar/releases/download/v{VERSION}/traccar-other-{VERSION}.zip'
DIGEST = 'f6c2958f7a8cfd31945f300fd087b7fe2a713385796553df84fa45d12b85283d'
TARGET = ROOT / 'runtime' / 'gps' / f'traccar-{VERSION}'


def install(archive=None):
    if (TARGET / 'tracker-server.jar').is_file():
        return TARGET
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=TARGET.parent) as tmp:
        work = Path(tmp)
        if archive is None:
            archive = work / 'traccar.zip'
            with requests.get(URL, stream=True, timeout=(15, 90)) as res, archive.open('wb') as out:
                res.raise_for_status()
                for part in res.iter_content(1024*1024):
                    out.write(part)
        with archive.open('rb') as fp:
            if hashlib.file_digest(fp, 'sha256').hexdigest() != DIGEST:
                raise ValueError('Traccar archive SHA-256 mismatch')
        package = work / 'package'
        with ZipFile(archive) as z:
            for name in z.namelist():
                if not (package / name).resolve().is_relative_to(package.resolve()):
                    raise ValueError('Invalid archive path')
            z.extractall(package)
        jar, = package.rglob('tracker-server.jar')
        jar.parent.rename(TARGET)
    return TARGET


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, help='Existing official portable zip')
    print(install(parser.parse_args().archive))
