"""Rebuild the offline game, verify the archive, then smoke-test its own PS server."""
import argparse
import hashlib
import http.client
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "work"
WORK.mkdir(exist_ok=True)
RELEASE = ROOT / "左纳乌怪车工坊.zip"
FILES = [ROOT / name for name in (
    ".nojekyll", "开始游玩.bat", "start-game.ps1", "index.html", "styles.css",
    "manifest.webmanifest", "交付清单.md", "SPEC_V7.md", "SPEC_V6.md", "vendor/three.module.min.js",
    "vendor/rapier.mjs", "checks/v3-physics.mjs", "checks/v6-physics.mjs",
    "checks/v6-geometry.mjs",
    "checks/v4-race.mjs", "checks/v6-course.mjs", "checks/v6-pack.mjs",
    "checks/v6-runs.mjs", "checks/v6-browser.cjs", "checks/package-v7.py",
    "checks/v7-trials.mjs", "checks/v7-physics.mjs", "checks/v7-gyro.mjs", "checks/v7-browser.cjs",
    "checks/v7/results.txt",
)]
FILES += sorted((ROOT / "src").glob("*.js"))
FILES += sorted((ROOT / "checks/v7").glob("*.jpg"))
NAMES = [p.relative_to(ROOT).as_posix() for p in FILES]


def run_node(folder, *args):
    proc = subprocess.run(["node", *args], cwd=folder, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
    sys.stdout.buffer.write(proc.stdout)
    sys.stdout.buffer.flush()
    proc.check_returncode()


def serve(folder, browser):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen(
        ["powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass",
         "-File", str(folder / "start-game.ps1"), "-NoBrowser", "-Port", str(port)],
        cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError(proc.stdout.read())
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=1):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise TimeoutError("Extracted service did not start")
        files = [n for n in NAMES if n.startswith(("src/", "vendor/")) or n in
                 ("index.html", "styles.css", "manifest.webmanifest")]
        host = "127.0.0.1"
        for n in files:
            for attempt in range(2):
                conn = http.client.HTTPConnection(host, port, timeout=8)
                conn.request("GET", "/" if n == "index.html" else "/" + n)
                response = conn.getresponse()
                body = response.read()
                conn.close()
                if response.status == 200:
                    break
                host = "localhost"
            assert response.status == 200 and body == (ROOT / n).read_bytes(), n
            if n.endswith((".js", ".mjs")):
                assert response.getheader("Content-Type").startswith("text/javascript")
            if n.endswith(".webmanifest"):
                assert json.loads(body)["display"] == "fullscreen"
                assert response.getheader("Content-Type").startswith("application/manifest+json")
        print("Extracted PS server OK:", len(files), "HTTP 200, all bytes and MIME verified", flush=True)
        if browser:
            run_node(folder, "checks/v6-browser.cjs", f"http://{host}:{port}/", str(WORK / "v7/zip-legacy"))
            run_node(folder, "checks/v7-browser.cjs", f"http://{host}:{port}/", str(WORK / "v7/zip-v7"))
    finally:
        if proc.poll() is None:
            proc.terminate()
        proc.wait(timeout=8)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", action="store_true", help="Run the full Edge suite from the extracted archive")
    opts = parser.parse_args()
    assert {"SPEC_V7.md", "SPEC_V6.md", "checks/v6-geometry.mjs", "checks/v6-browser.cjs"}.issubset(NAMES)
    assert {"src/randomizer.js", "src/ai.js", "src/obstacles.js", ".nojekyll"}.issubset(NAMES)
    assert {"SPEC_V7.md", "src/gyro.js", "src/trials.js", "checks/v7-browser.cjs",
            "checks/v7-trials.mjs", "checks/v7-physics.mjs"}.issubset(NAMES)
    for path in FILES:
        if path.suffix in {".js", ".css", ".html"} and "vendor" not in path.parts:
            for prefix in ("https://", "http://"):
                assert prefix not in path.read_text("utf-8").replace("http://www.w3.org/2000/svg", ""), path
    assert len(NAMES) == len(set(NAMES))
    assert (ROOT / ".nojekyll").stat().st_size == 0
    assert all(name in NAMES for name in ("vendor/three.module.min.js", "vendor/rapier.mjs"))
    assert "visualViewport" in (ROOT / "src/main.js").read_text("utf-8")
    assert 'rel="manifest"' in (ROOT / "index.html").read_text("utf-8")
    assert all(token in (ROOT / "index.html").read_text("utf-8") for token in
               ("▲抬头", "▼压头", "PitchUp", "PitchDown", 'data-act="fullscreen"'))
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        draft = Path(tmp) / "V7.zip"
        with zipfile.ZipFile(draft, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for path, name in zip(FILES, NAMES):
                z.write(path, name)
        folder = Path(tmp) / "V7 验收解压"
        with zipfile.ZipFile(draft) as z:
            assert z.testzip() is None and z.namelist() == NAMES
            z.extractall(folder)
        for path, name in zip(FILES, NAMES):
            assert path.read_bytes() == (folder / name).read_bytes(), name
        run_node(folder, "checks/v6-geometry.mjs")
        run_node(folder, "checks/v7-gyro.mjs")
        run_node(folder, "checks/v7-physics.mjs")
        run_node(folder, "checks/v7-trials.mjs")
        serve(folder, opts.browser)
        backup = WORK / "V7升级前-原始交付.zip"
        if RELEASE.exists() and not backup.exists():
            shutil.copyfile(RELEASE, backup)
        if RELEASE.exists() and hashlib.sha256(RELEASE.read_bytes()).digest() == hashlib.sha256(draft.read_bytes()).digest():
            print("Verified identical release")
        else:
            draft.replace(RELEASE)
    print("ZIP OK:", len(NAMES), "entries,", RELEASE.stat().st_size, "bytes")
    print("SHA256", hashlib.sha256(RELEASE.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
