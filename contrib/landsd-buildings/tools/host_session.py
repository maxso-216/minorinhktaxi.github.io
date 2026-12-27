"""Temporary browser and public-file access for the published simulator.

No game files are installed. After the menu loads, the browser goes offline.
Only known, fixed public filenames can be retrieved by a separate GET client.
No cookies, body, query, referrer or headers from the page are forwarded.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import time
import urllib.request

from playwright.sync_api import Error as PlaywrightError

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", str(ROOT / ".cache"))
ORIGIN = "https://minorinhktaxi.github.io/"
URL = ORIGIN + "full.html"
TREE = "https://api.github.com/repos/minorinhktaxi/minorinhktaxi.github.io/git/trees/HEAD?recursive=1"
ROSTER = ROOT / ".cache" / "public-paths.json"
GRID = re.compile(r"grid-[0-9a-f]{16}/-?[0-9]{1,10}\.bin")
ASSET = re.compile(r"assets/[0-9a-f]{16}\.(?:bin|json|js|jpg|webp|png)")
TYPES = {
    "bin": "application/octet-stream", "json": "application/json",
    "js": "application/javascript", "jpg": "image/jpeg",
    "webp": "image/webp", "png": "image/png"
}


def browser_options(headless: bool, software: bool = False) -> dict:
    """Headless verification uses CPU rendering, independent of the desktop."""
    options = {"headless": headless}
    if headless or software:
        env = {**os.environ, "NODEVICE_SELECT": "1"}
        if headless:
            # Mesa's device-selection layer may otherwise wait for a Wayland
            # compositor even when using an entirely software-based renderer.
            for key in ("DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY"):
                env.pop(key, None)
        options.update(env=env, args=[
            "--use-gl=angle", "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader", "--disable-gpu-compositing"
        ])
    return options


def initial_route(route):
    """Only the public simulator and its native dependencies may load at boot."""
    request = route.request
    if (request.url.startswith(ORIGIN) and request.method == "GET"
            and request.resource_type not in ("media", "font", "eventsource")):
        route.continue_()
    else:
        route.abort()


@dataclass(frozen=True)
class PublishedFile:
    url: str
    size: int
    oid: str
    kind: str
    mime: str

    def matches(self, data: bytes) -> bool:
        # Verify the exact Git blob for this published version, in memory.
        return (len(data) == self.size and hashlib.sha1(
            f"blob {self.size}\0".encode() + data, usedforsecurity=False
        ).hexdigest() == self.oid)


def select_files(entries):
    allowed = {}
    for record in entries:
        path = record.get("path", "")
        size, oid = record.get("size"), record.get("sha", "")
        if record.get("type") != "blob":
            continue
        if GRID.fullmatch(path):
            kind, limit = "grid", 2 << 20
        elif ASSET.fullmatch(path):
            kind, limit = "asset", 16 << 20
        else:
            continue
        if not isinstance(size, int) or not 0 < size <= limit or not re.fullmatch("[0-9a-f]{40}", oid):
            continue
        file = PublishedFile(ORIGIN + path, size, oid, kind, TYPES[path.rsplit(".", 1)[1]])
        allowed[file.url] = file
    return allowed


def public_roster(script_urls):
    """Cache public names and lengths only. Refresh on a changed simulator."""
    if ROSTER.is_file() and time.time() - ROSTER.stat().st_mtime < 6 * 3600:
        try:
            existing = select_files(json.loads(ROSTER.read_text()))
            if existing and script_urls and all(url in existing for url in script_urls):
                return existing
        except (ValueError, TypeError, AttributeError):
            pass
    request = urllib.request.Request(TREE, headers={"Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=20) as result:
        listing = json.load(result)
    if listing.get("truncated") or not listing.get("tree"):
        raise RuntimeError("Incomplete directory of public map files")
    rows = [{k: item.get(k) for k in ("type", "size", "sha", "path")}
            for item in listing["tree"] if item.get("type") == "blob"]
    files = select_files(rows)
    if not files or not script_urls or any(url not in files for url in script_urls):
        raise RuntimeError("The published map directory and game build are out of sync")
    ROSTER.parent.mkdir(parents=True, exist_ok=True)
    tmp = ROSTER.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(rows, separators=(",", ":")))
    tmp.replace(ROSTER)
    return files


class NativeStream:
    """Answer *only* offline reads for exact entries of the public file list."""

    def __init__(self, client, allowed):
        self.client = client
        self.allowed = allowed
        self.counts = Counter()
        self.closed = False

    def lookup(self, request):
        if (self.closed or request.method != "GET" or request.post_data_buffer is not None
                or request.resource_type not in ("fetch", "xhr", "image", "script")
                or request.is_navigation_request()):
            return None
        return self.allowed.get(request.url)

    def handle(self, route):
        file = self.lookup(route.request)
        if file is None:
            self.counts["blocked"] += 1
            route.abort()
            return
        # The request URL, method and headers are constructed from fixed
        # public metadata. A page never receives an outbound network handle.
        response = None
        try:
            response = self.client.get(file.url, max_redirects=0, timeout=22000, max_retries=1)
            if response.status != 200:
                raise ValueError("unexpected response status")
            blob = response.body()
            if not file.matches(blob):
                raise ValueError("resource version mismatch")
            route.fulfill(status=200, content_type=file.mime, body=blob)
            self.counts[file.kind] += 1
        except (ValueError, PlaywrightError) as error:
            if not self.closed:
                self.counts["failed"] += 1
                if self.counts["failed"] <= 3:
                    print("Native map read failed", file.url[len(ORIGIN):], type(error).__name__, flush=True)
                try:
                    route.abort()
                except PlaywrightError:
                    pass
        finally:
            if response is not None:
                response.dispose()

    def close(self):
        self.closed = True
        if self.client:
            self.client.dispose()


def disconnect(page, playwright, *, stream=False):
    """Always disconnect before attaching any local script, logo, or data."""
    if page.url.split("#")[0] != URL:
        raise RuntimeError("Unexpected simulator URL")
    scripts = page.evaluate(r"""() => Array.from(document.scripts, e=>e.src)
        .filter(src => /^https:\/\/minorinhktaxi\.github\.io\/assets\/[0-9a-f]{16}\.js$/.test(src))""")
    allowed = {}
    if stream:
        try:
            allowed = public_roster(scripts)
        except (OSError, RuntimeError, ValueError) as error:
            print("Public road directory unavailable.", str(error)[:130], flush=True)
            print("Only the preloaded area will be available. Relaunch to try again.", flush=True)
    page.context.set_offline(True)
    page.context.route("**/*", lambda route: route.abort())
    page.unroute("**/*", initial_route)
    client = playwright.request.new_context() if allowed else None
    reader = NativeStream(client, allowed)
    page.route("**/*", reader.handle)
    if page.evaluate("navigator.onLine") or page.url.split("#")[0] != URL:
        reader.close()
        raise RuntimeError("Failed to isolate the game before importing any files")
    return reader
