"""Run a loopback-only Traccar OsmAnd receiver for the RADIUS console (Java 21+)."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from xml.etree import ElementTree as ET

from setup_traccar_gateway import TARGET

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.gps_tracking import GPS_DIR, gateway_token


def write_config(directory, port, forward_url):
    directory.mkdir(parents=True, exist_ok=True)
    entries = {
        'database.memory': 'true', 'database.registerUnknown': 'true',
        'protocols.enable': 'osmand', 'osmand.address': '127.0.0.1', 'osmand.port': str(port),
        'web.address': '127.0.0.1', 'web.port': '0', 'geocoder.enable': 'false',
        'geolocation.enable': 'false', 'speedLimit.enable': 'false', 'filter.enable': 'false',
        'server.statistics': '', 'forward.type': 'json', 'forward.url': forward_url,
        'forward.header': 'Authorization: Bearer ' + gateway_token(directory),
        'forward.retry.enable': 'true', 'logger.console': 'false',
        'logger.file': str(directory / 'traccar.log'),
    }
    root = ET.Element('properties')
    for key, value in entries.items():
        ET.SubElement(root, 'entry', {'key':key}).text = value
    config = directory / 'traccar-local.xml'
    config.write_bytes(b'<?xml version="1.0" encoding="UTF-8"?>\n'
                       b'<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">\n'
                       + ET.tostring(root, encoding='utf-8'))
    return config


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--java', default=os.getenv('RADIUS_JAVA') or shutil.which('java'))
    parser.add_argument('--port', type=int, default=15055)
    parser.add_argument('--forward-url', default='http://127.0.0.1:8000/gps/ingest/traccar')
    args = parser.parse_args()
    if not args.java or not (TARGET / 'tracker-server.jar').is_file():
        parser.exit(1, 'Install the official package with setup_traccar_gateway.py and specify Java 21+ using --java.\n')
    config = write_config(GPS_DIR, args.port, args.forward_url)
    result = subprocess.run([args.java, '-Xms32m', '-Xmx192m', '-jar', 'tracker-server.jar', str(config)], cwd=TARGET)
    sys.exit(result.returncode)
