"""Sample ordinary generated building visuals at all native starting points.

The check observes calls to the native tile compiler before and after the
add-on's filter. Only aggregate counts are reported. This temporary, headless
session does not write game assets or records to disk.
"""
from playwright.sync_api import sync_playwright
from host_session import browser_options, disconnect
from play_island import attach, choose_start, details, load_host, pack_snapshot

STARTS = ("gloucester","corridor","western","eastern","bypass","cross-harbour")


def run():
    with pack_snapshot() as packs, sync_playwright() as pw:
        browser = pw.chromium.launch(**browser_options(True))
        reader = None
        try:
            context = browser.new_context(service_workers="block",viewport={"width":740,"height":436})
            context.route_web_socket("**/*", lambda ws:ws.close())
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda e:errors.append(str(e)))
            load_host(page)
            reader = disconnect(page,pw,stream=True)
            if not reader.allowed:
                raise RuntimeError("The live directory is required to sample different starting areas")
            page.evaluate("""() => {
              const build=window.buildDistrictTile, update=DistrictWorld.prototype.update;
              const kept=new WeakSet(),seen=new WeakSet();
              window.sample={kept,seen};
              DistrictWorld.prototype.update=function(...args){
                sample.world=this;
                return update.apply(this,args);
              };
              window.buildDistrictTile=function(tile,data,...args){
                for(const record of tile.buildings||[])kept.add(record);
                return build.call(this,tile,data,...args);
              };
            }""")
            panel = attach(page,packs,True,"low")
            if details(panel)["scenery"]!="survey":
                raise RuntimeError("Install all sheets and rebuild the atlas to sample survey mode")
            page.evaluate("""() => {
              const build=window.buildDistrictTile;
              window.buildDistrictTile=function(tile,data,...args){
                for(const record of tile.buildings||[])sample.seen.add(record);
                return build.call(this,tile,data,...args);
              };
              sample.counts=()=>{
                const data=sample.world?.data;
                if(!data)return null;
                const records=Array.from(data.tiles.values()).flatMap(t=>t.buildings||[])
                    .filter(r=>sample.seen.has(r));
                const ordinary=records.filter(r=>!r.hall&&
                    !data.facades?.byPlot?.has(data.foundationPlot?.get(r.id)??r.id));
                return {ordinary:ordinary.length,kept:ordinary.filter(r=>sample.kept.has(r)).length,
                  interactive:records.length-ordinary.length};
              };
            }""")
            for key in STARTS:
                choose_start(page,key)
                page.wait_for_timeout(3000)
                page.wait_for_function("sample.counts()?.ordinary>0",timeout=45000)
                stats=page.evaluate("sample.counts()")
                print(key,stats,flush=True)
                if stats["kept"]:
                    raise RuntimeError(f"Original ordinary buildings still drawn at {key}")
            page.locator("#go").click(timeout=40000)
            page.wait_for_function("document.querySelector('#landmark-source').dataset.pixels==='yes'",timeout=90000)
            state=details(panel)
            if (state.get("error") or errors or reader.counts["failed"]
                    or page.evaluate("document.getElementById('scene').getContext('webgl2').getError()")):
                raise RuntimeError(f"Failed to render after switching areas {errors} {state}")
            print(f"Suppressed {state['replaced']} ordinary building records, "
                  f"including {state['unmatched']} with no overlapping mesh. WebGL OK.")
        finally:
            if reader:
                reader.close()
            if browser.is_connected():
                browser.close()


if __name__=="__main__":
    run()
