"""Load the original HK Taxi Simulator's Island map with a local 3D layer."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, Error as PlaywrightError, TimeoutError as PlaywrightTimeout
from host_session import ROOT, URL, browser_options, disconnect, initial_route

ADDON = ROOT/"addon"/"island"


@contextmanager
def pack_snapshot(*, skyline=True):
    """Keep the chosen versions readable if a rebuild finishes while driving."""
    (ROOT/".cache").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="map-session-",dir=ROOT/".cache") as folder:
        paths=[]
        folders=[("packs","*.hki")]
        if skyline:
            folders.append(("skyline","*.hkl"))
        for kind,extension in folders:
            for source in sorted((ADDON/kind).glob(extension)):
                if source.is_symlink() or not source.is_file():
                    continue
                link=Path(folder)/source.name
                try:
                    os.link(source,link)
                    paths.append(link)
                except OSError:
                    # Filesystems without hard links can still be used for play.
                    paths.append(source)
        if not any(p.suffix==".hki" for p in paths):
            raise SystemExit("No Island packs found. Run tools/pack_island.py first.")
        yield paths


def load_host(page, target=URL):
    requests=set()
    page.on("request",lambda r:requests.add(r.url))
    page.on("requestfinished",lambda r:requests.discard(r.url))
    page.on("requestfailed",lambda r:requests.discard(r.url))
    page.route("**/*",initial_route)
    page.goto(target,wait_until="domcontentloaded",timeout=150000)
    for _ in range(10):
        try:
            page.wait_for_function("""() => {
              const go=document.querySelector('#go');
              return (go && !go.disabled && document.getElementById('splash')?.hidden) ||
                     window.crash || document.querySelector('#retryBoot')?.offsetWidth;
            }""",polling=200,timeout=23000)
            break
        except PlaywrightTimeout:
            pending=[url.split("?")[0][-45:] for url in requests][:5]
            print("Waiting for the hosted game…", pending or page.locator('body').inner_text()[:140],flush=True)
    else:
        raise RuntimeError("Hosted game still loading after 230 seconds")
    if page.evaluate("Boolean(window.crash || document.querySelector('#retryBoot')?.offsetWidth)"):
        raise RuntimeError("The hosted game could not load: "+page.locator('body').inner_text()[:250])
    if page.url.split('#')[0]!=URL:
        raise RuntimeError("Unexpected game page, stopping before local data is read")


def survey_area(paths):
    """Only enable wholesale visual replacement for the verified pack set."""
    manifest=ADDON/"area.json"
    if not manifest.is_file():
        return None
    try:
        area=json.loads(manifest.read_text())
        installed={p.stem:p.stat().st_size for p in paths if p.suffix==".hki"}
        if (area["sheets"]==installed and area["expected"]>0 and area["rings"]
                and area["reference"]==[836590,813466] and area["scale"]==4):
            return {k:area[k] for k in ("rings","scale","expected")}
    except (OSError,ValueError,TypeError,KeyError):
        pass
    return None


def attach(page, paths, test=False, quality="standard", keep_unmatched=False):
    if page.evaluate("navigator.onLine"):
        raise RuntimeError("Browser must be offline before opening any local files")
    code=(ADDON/"layer.js").read_text()
    page.add_script_tag(content=(ADDON/"terrain.js").read_text())
    hills=ADDON/"hills.bin"
    if hills.is_file() and survey_area(paths):
        page.evaluate("""() => {
          const input=document.createElement('input');
          input.id='island-heights';input.type='file';input.hidden=true;
          document.body.appendChild(input);
        }""")
        upload=page.locator("#island-heights")
        upload.set_input_files(hills)
        upload.evaluate("el=>{const file=el.files[0];el.remove();return LandsTerrain.load(file)}")
    page.add_script_tag(content=code)
    panel=page.locator("#landmark-source")
    panel.evaluate("(el, name)=>el.dataset.quality=name",quality)
    if not keep_unmatched:
        area=survey_area(paths)
        if area:
            panel.evaluate("(el, area)=>el.surveyArea=area",area)
        else:
            print("Incomplete survey area. Keeping unmatched native buildings.",flush=True)
    if test:
        panel.evaluate("el=>el.dataset.testing='yes'")
    page.locator("#landmark-source input").set_input_files(paths,timeout=120000)
    page.wait_for_function("""() => {
        const b=document.getElementById('landmark-source');
        return +b.dataset.count>0 || b.dataset.error;
    }""",timeout=120000)
    if panel.get_attribute("data-error"):
        raise RuntimeError(panel.inner_text())
    return panel


def details(panel):
    return panel.evaluate("el=>({...el.dataset})")


def start_job(page):
    page.locator("#phoneTaxi").click(timeout=45000)
    page.wait_for_function("""() => document.body.classList.contains('taxi-offer')
        && document.querySelector('#tdGo')?.offsetWidth""", timeout=85000)


def test_drive(page,panel,errors,job=False):
    if job:
        page.locator("#tdGo").click(timeout=35000)
        page.wait_for_function("""() => {
            const classes=document.body.classList;
            if(!classes.contains('taxi-on') || classes.contains('taxi-offer'))return false;
            const target=document.getElementById('taxiRadar');
            if(!target?.offsetWidth)return false;
            const sample=document.createElement('canvas');
            sample.width=sample.height=32;
            const pen=sample.getContext('2d');
            pen.drawImage(target,0,0,32,32);
            return new Set(new Uint32Array(pen.getImageData(0,0,32,32).data.buffer)).size>5;
        }""",timeout=60000)
        print("Native simulated fare accepted. Route radar is visible.",flush=True)
    else:
        page.locator("#go").click(timeout=45000)
    try:
        page.wait_for_function("""() => {
          const d=document.querySelector('#landmark-source').dataset;
          return d.error || window.crash || (+d.visible>2 && +d.replaced>1 && d.pixels==='yes');
        }""",timeout=100000)
        state=details(panel)
        assert not state.get("error"), state
        assert int(state.get("replaced",0))>1 and state.get("pixels")=="yes", state
        page.keyboard.down("w")
        page.wait_for_function("Number(document.querySelector('#kph').textContent)>3",timeout=40000)
        page.keyboard.up("w")
        speed=page.locator("#kph").text_content()
        print("Native driving HUD",speed,"km/h",flush=True)
        page.keyboard.press("F8")
        page.wait_for_function("document.querySelector('#landmark-source').dataset.applied==='false'")
        print("F8 restored the native view.",flush=True)
        panel.locator("button").click()
        page.wait_for_function("document.querySelector('#landmark-source').dataset.applied==='true'")
        gl=page.evaluate("document.querySelector('#scene').getContext('webgl2').getError()")
        assert gl==0 and not errors,(gl,errors[:4])
        print("WebGL OK",flush=True)
    finally:
        print("Layer",details(panel),"errors",errors[:4],flush=True)


STARTS={"native":None,"gloucester":"告士打道","cross-harbour":"紅隧","western":"西隧",
        "eastern":"東隧","corridor":"東廊","bypass":"繞道"}


def choose_start(page,key):
    name=STARTS[key]
    if name:
        button=page.locator("button[data-tunnel]").filter(has_text=re.compile(r"^\s*"+re.escape(name)+r"\s*$"))
        button.click(timeout=30000)
        page.wait_for_function("""name => Array.from(document.querySelectorAll('[data-tunnel]')).some(
            el=>el.textContent.trim()===name && el.getAttribute('aria-pressed')==='true'
        ) && !document.querySelector('#go').disabled""",arg=name,timeout=45000)


def run(args):
    with pack_snapshot() as paths, sync_playwright() as pw:
        browser=pw.chromium.launch(**browser_options(args.check,args.software))
        reader=None
        try:
            context=browser.new_context(service_workers="block",no_viewport=not args.check,
                viewport={"width":760,"height":440} if args.check else None)
            context.route_web_socket("**/*",lambda ws:ws.close())
            page=context.new_page()
            errors=[]
            page.on("pageerror",lambda e:(errors.append(str(e.stack or e)[:420]),print("Browser error",str(e)[:140],flush=True)))
            page.on("console",lambda m:print(m.text[:200],flush=True) if "WebGL: INVALID" in m.text else None)
            print("Loading the published HK Taxi Simulator…",flush=True)
            load_host(page)
            if args.no_stream:
                choose_start(page,args.start)
                page.wait_for_timeout(3600)
            reader=disconnect(page,pw,stream=not args.no_stream)
            print("Browser offline. Opening",sum(p.suffix==".hki" for p in paths),"map packs.",flush=True)
            if reader.allowed:
                print("Read-only streaming of published road and map files enabled.",flush=True)
            quality=args.quality or ("low" if args.software else "standard")
            panel=attach(page,paths,args.check,quality,args.keep_unmatched)
            if not args.no_stream and not args.job and reader.allowed:
                choose_start(page,args.start)
            print("Island layer ready.",details(panel),flush=True)
            if args.job:
                if not reader.allowed:
                    raise RuntimeError("The simulator needs road streaming for fares. Check your connection and relaunch.")
                start_job(page)
            if args.check:
                try:
                    test_drive(page,panel,errors,job=args.job)
                finally:
                    print("Published map reads",dict(reader.counts),flush=True)
                if not args.no_stream and args.start=="gloucester":
                    assert reader.counts["grid"] and not reader.counts["failed"],reader.counts
            else:
                print("Choose 接單 to accept the simulated fare." if args.job else
                      "Choose 出發 to drive, or 的士接單 for fares.",flush=True)
                print("F8 toggles the buildings. Close the game window to quit.",flush=True)
                try:page.wait_for_event("close",timeout=0)
                except PlaywrightError:
                    if browser.is_connected() and not page.is_closed():raise
        finally:
            if reader: reader.close()
            if browser.is_connected(): browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(
        prog="python tools/play_island.py",
        description="Open the published simulator with local Lands Department buildings on Hong Kong Island and Ap Lei Chau.",
        epilog="During driving, F8 switches between the original view and HK 3D.")
    parser.add_argument("--check",action="store_true",help="Run a headless CPU-only driving and rendering test")
    parser.add_argument("--job",action="store_true",help="Open the original simulator's passenger offer directly")
    parser.add_argument("--start",choices=STARTS,default="gloucester",help="Select a starting road in the game menu")
    parser.add_argument("--software",action="store_true",help="Use the CPU for Chromium graphics")
    parser.add_argument("--quality",choices=["low","standard","high"],
                        help="Building texture and distance budget. Defaults to standard, or low with --software")
    parser.add_argument("--keep-unmatched",action="store_true",
                        help="Keep generated buildings where no government model overlaps the native footprint")
    parser.add_argument("--no-stream",action="store_true",help="Restrict the game to the area preloaded at startup")
    args=parser.parse_args()
    if args.job and args.no_stream:
        parser.error("The simulator selects passenger locations across the map. --job requires road streaming.")
    run(args)
