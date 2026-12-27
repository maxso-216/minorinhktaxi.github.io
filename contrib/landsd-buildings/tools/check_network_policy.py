"""Unit checks for the isolated hosted-game file allowlist."""
import hashlib
import io
from contextlib import redirect_stdout
from types import SimpleNamespace
from unittest.mock import Mock
from host_session import ORIGIN, NativeStream, select_files, initial_route


def blob(path,data=b"road"):
    oid=hashlib.sha1(f"blob {len(data)}\0".encode()+data,usedforsecurity=False).hexdigest()
    return {"type":"blob","path":path,"size":len(data),"sha":oid}


def request(url,*,method="GET",kind="fetch",body=None,navigation=False):
    return SimpleNamespace(url=url,method=method,resource_type=kind,
        post_data_buffer=body,is_navigation_request=lambda:navigation)


def test():
    good_grid=blob("grid-0123456789abcdef/-21.bin")
    good_asset=blob("assets/0123456789abcdef.js")
    paths=select_files([
        good_grid,good_asset,
        {"type":"tree","path":"grid-0123456789abcdef/0.bin"},
        blob("grid-0123456789abcdef/too-deep/0.bin"),
        blob("assets/../../index.html"),
        {**good_grid,"size":(2<<20)+1},
        {**good_asset,"sha":"not-a-git-blob"},
        blob("assets/0123456789abcdef.svg"),
    ])
    assert len(paths)==2,paths
    file=paths[ORIGIN+good_grid["path"]]
    assert file.matches(b"road") and not file.matches(b"other")
    stream=NativeStream(None,paths)
    assert stream.lookup(request(file.url))==file
    for rejected in [
        request(file.url,method="POST"),
        request(file.url,body=b"page input"),
        request(file.url,kind="websocket"),
        request(file.url,kind="document"),
        request(file.url,navigation=True),
        request(file.url+"?extra=1"),
        request(file.url.replace(ORIGIN,"https://outside.invalid/")),
    ]:
        assert stream.lookup(rejected) is None,rejected
    stream.close()
    assert stream.lookup(request(file.url)) is None

    client=Mock()
    stream=NativeStream(client,paths)
    for status,body,permitted in [(200,b"road",True),(302,b"road",False),(200,b"roam",False),(200,b"short",False)]:
        route=Mock()
        route.request=request(file.url)
        route.request.headers={"X-Page-Data":"not-for-forwarding"}
        response=Mock(status=status)
        response.body.return_value=body
        client.get.return_value=response
        with redirect_stdout(io.StringIO()):
            stream.handle(route)
        client.get.assert_called_once_with(file.url,max_redirects=0,timeout=22000,max_retries=1)
        response.dispose.assert_called_once_with()
        if permitted:
            route.fulfill.assert_called_once_with(status=200,content_type=file.mime,body=body)
            route.abort.assert_not_called()
        else:
            route.abort.assert_called_once_with()
            route.fulfill.assert_not_called()
        if status!=200:
            response.body.assert_not_called()
        client.reset_mock()
    other=Mock()
    other.request=request(file.url+"?extra=1")
    stream.handle(other)
    other.abort.assert_called_once_with()
    client.get.assert_not_called()
    assert stream.counts=={"grid":1,"failed":3,"blocked":1}
    stream.close()
    client.dispose.assert_called_once_with()

    class Route:
        def __init__(self,url,method="GET"):
            self.request=SimpleNamespace(url=url,method=method,resource_type="script")
            self.action=None
        def continue_(self):self.action="continued"
        def abort(self):self.action="aborted"

    for url,method,expect in [
        (ORIGIN,"GET","continued"),
        (ORIGIN+"assets/0123456789abcdef.js","GET","continued"),
        (ORIGIN+"full.html","POST","aborted"),
        ("https://minorinhktaxi.github.io.attacker.invalid/full.html","GET","aborted"),
        ("https://outside.invalid/full.html","GET","aborted"),
    ]:
        route=Route(url,method);initial_route(route)
        assert route.action==expect,(url,route.action)
    print("Public paths, isolated GETs, content checks and redirect rejection passed")


if __name__=="__main__":test()
