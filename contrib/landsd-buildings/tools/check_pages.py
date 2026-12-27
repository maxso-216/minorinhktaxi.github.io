"""Exercise the fork's GitHub Pages demo without a server or network access."""
from __future__ import annotations

import argparse
from collections import Counter
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout

ROOT=Path(__file__).resolve().parents[3]
if any((ROOT.parent/".cache").glob("chromium*")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH",str(ROOT.parent/".cache"))
else:
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH",str(Path(__file__).resolve().parents[1]/".cache"))
from host_session import browser_options

ORIGIN="https://maxso-216.github.io"
PAGES="/minorinhktaxi.github.io"
URL=ORIGIN+PAGES+"/full.html?buildings=1"


def run(hillside):
    requests=Counter()
    denied=[]
    errors=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(**browser_options(True))
        context=browser.new_context(offline=True,service_workers="block",
            viewport={"width":896,"height":504},device_scale_factor=1)
        context.route_web_socket("**/*",lambda socket:socket.close())

        def local_file(route):
            url=urlparse(route.request.url)
            if url.scheme!="https" or url.netloc!="maxso-216.github.io" or not url.path.startswith(PAGES+"/"):
                denied.append((route.request.method,route.request.url[:180]))
                return route.abort()
            if route.request.method!="GET":
                denied.append((route.request.method,route.request.url[:180]))
                return route.abort()
            name=unquote(url.path[len(PAGES)+1:])
            path=(ROOT/name).resolve()
            if ROOT.resolve() not in path.parents and path!=ROOT.resolve():
                denied.append(("PATH",name));return route.abort()
            requests[name]+=1
            if path.is_dir():
                path=path/"index.html"
            if not path.is_file():
                errors.append("404 "+name);return route.fulfill(status=404,body="Missing local Pages file")
            return route.fulfill(path=str(path))

        context.route("**/*",local_file)
        home=context.new_page()
        home.goto(ORIGIN+PAGES+"/",wait_until="domcontentloaded",timeout=90000)
        menu=[home.locator("#book").get_attribute("href"),
              home.locator("#free").get_attribute("href"),
              home.locator("#quick").get_attribute("href")]
        if not all(menu):raise AssertionError("The existing simulator menu is incomplete")
        home.close()
        page=context.new_page()
        page.on("pageerror",lambda error:errors.append("pageerror "+str(error)[:400]))
        page.on("console",lambda message: errors.append(
            "console "+message.type+": "+message.text[:240]) if message.type=="error" else None)
        page.goto(URL+("#road=1071,13" if hillside else ""),wait_until="domcontentloaded",timeout=90000)
        try:
            page.wait_for_function("""() => {
              const b=document.querySelector('#landsdToggle');
              return b && b.dataset.models==='22048' && b.dataset.tiles==='2927';
            }""",timeout=45000)
        except PlaywrightTimeout:
            print("Startup diagnostic",page.evaluate("""() => ({
              url:location.href,probe:window.__landsdDemo,
              toggle:(()=>{const e=document.querySelector('#landsdToggle');return e&&{
                html:e.outerHTML.slice(0,600),data:{...e.dataset},disabled:e.disabled}})(),
              status:document.querySelector('#landsdStatus')?.textContent,
              menu:document.querySelector('#begin')?.innerText?.slice(0,500),
              boot:document.querySelector('#progressText')?.textContent,
              crash:document.querySelector('#retryBoot')?.hidden===false,
              scripts:Array.from(document.scripts).map(s=>s.src).filter(Boolean)
            })"""))
            print("Requests",requests.most_common(15),"404s",errors[:20],"outside",denied[:10])
            raise
        page.locator("#begin").wait_for(state="visible",timeout=45000)
        if not hillside:
            start=page.locator('button[data-tunnel="64920"]')
            start.click(timeout=35000)
            page.wait_for_function("""() => Array.from(document.querySelectorAll('[data-tunnel]'))
              .some(b=>b.textContent.trim()==='告士打道'&&b.getAttribute('aria-pressed')==='true')""",
              timeout=35000)
            page.wait_for_timeout(300)
        page.locator("#go").click(timeout=35000)
        try:
            page.wait_for_function("""() => {
              const b=document.querySelector('#landsdToggle');
              return b && Number(b.dataset.drawn)>0 && Number(b.dataset.resident)>0;
            }""",timeout=60000)
        except PlaywrightTimeout:
            print("Render diagnostic",page.evaluate("""() => ({
              enabled:document.querySelector('#landsdToggle')?.outerHTML,
              status:document.querySelector('#landsdStatus')?.textContent,
              game:[document.body.className,document.querySelector('#name')?.textContent,
                document.querySelector('#kph')?.textContent,document.querySelector('#scene')
                  ?.getContext('webgl2')?.getError()],
              loader:document.querySelector('#progressText')?.textContent,
              cache:typeof DistrictWorld!=='undefined'?Array.from(window.__landsdDemo?
                [document.querySelector('#landsdToggle')?.dataset]:[]):[],
              pageErrors:performance.getEntriesByType('resource')
                .filter(x=>x.name.includes('/buildings/data/')).map(x=>[x.name,x.responseEnd-x.startTime])
            })"""))
            print("Requests",requests.most_common(24),"errors",errors[:20],"outside",denied[:10])
            page.screenshot(path=str(ROOT.parent/".cache"/"pages-debug.png"),timeout=45000)
            raise
        if hillside:
            page.wait_for_function("document.querySelector('#name')?.textContent.includes('薄扶林道')",
                                   timeout=35000)
            page.mouse.move(400,198)
            page.mouse.down()
            page.mouse.move(169,82)
            page.mouse.up()
            page.wait_for_function("Number(document.querySelector('#landsdToggle').dataset.terrainVertices)>0",
                                   timeout=45000)
        page.wait_for_timeout(10000)
        first=page.evaluate("""() => ({
          count:document.querySelector('#landsdToggle').dataset.models,
          replaced:document.querySelector('#landsdToggle').dataset.replaced,
          drawn:document.querySelector('#landsdToggle').dataset.drawn,
          visible:document.querySelector('#landsdToggle').dataset.visible,
          resident:document.querySelector('#landsdToggle').dataset.resident,
          pending:document.querySelector('#landsdToggle').dataset.pending,
          reads:document.querySelector('#landsdToggle').dataset.reads,
          terrainVertices:document.querySelector('#landsdToggle').dataset.terrainVertices,
          terrainReady:document.querySelector('#landsdToggle').dataset.terrainReady,
          buildCalls:document.querySelector('#landsdToggle').dataset.buildCalls,
          buildingTests:document.querySelector('#landsdToggle').dataset.buildingTests,
          worldUpdates:document.querySelector('#landsdToggle').dataset.worldUpdates,
          mib:document.querySelector('#landsdToggle').dataset.mib,
          error:document.querySelector('#landsdToggle').dataset.error||null,
          webgl:document.querySelector('#scene').getContext('webgl2').getError()
        })""")
        if first["terrainReady"]!="true":raise AssertionError("Terrain data did not load")
        if first["error"] or int(first["drawn"])<1 or first["webgl"]!=0:
            raise AssertionError("Government building layer did not render "+str(first))
        if int(first.get("replaced") or 0)<1:
            raise AssertionError("No matched simulator building was replaced "+str(first))
        if hillside and int(first["terrainVertices"])<1:
            raise AssertionError("No terrain samples applied")
        screenshot=ROOT.parent/".cache"/("pages-hill.png" if hillside else "pages-demo.png")
        screenshot.parent.mkdir(exist_ok=True)
        page.screenshot(path=str(screenshot),timeout=45000)
        page.keyboard.down("w")
        try:
            page.wait_for_function("Number(document.querySelector('#kph')?.textContent)>3",timeout=22000)
        finally:
            page.keyboard.up("w")
        speed=page.locator("#kph").text_content()
        if not speed or int(speed)<=3:raise AssertionError("The native taxi did not accelerate")
        page.keyboard.press("F8")
        page.wait_for_function("""()=>document.querySelector('#landsdToggle')
          ?.getAttribute('aria-pressed')==='false'""",timeout=10000)
        page.wait_for_timeout(300)
        off=page.locator("#landsdToggle").get_attribute("aria-pressed")
        page.locator("#landsdToggle").click()
        page.wait_for_function("""()=>document.querySelector('#landsdToggle')
          ?.getAttribute('aria-pressed')==='true'""",timeout=10000)
        if off!="false":raise AssertionError("F8 did not restore the original building setting")
        if errors or denied:
            raise AssertionError("Unexpected browser failures. "+str(errors[:8])+" "+str(denied[:8]))
        print("Offline GitHub Pages test passed. Menu routes",menu,"native taxi speed",speed,"km/h")
        print("Island source",first)
        print("Downloaded building files",sum(n for k,n in requests.items()
              if k.startswith("buildings/data/")), "requests")
        print("Any outside request",len(denied),"· Browser errors",len(errors))
        print("Screenshot",screenshot)
        context.close();browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hillside",action="store_true",help="View Pok Fu Lam Road from the side")
    run(parser.parse_args().hillside)
