"""Local server uses the same runtime as deployment."""
import os, urllib.parse
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from lib.genrank_service import get_data
from lib.catalog import render, route
ROOT=Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT/'public'),**kw)
    def do_GET(self):
        path=route(self.path)
        if path in ('/','/api/genrank','/sitemap.xml','/share.png','/category/luggage.html') or path.startswith(('/purposes/','/products/','/catalog-share/')):
            status,ctype,body=render(path,get_data());self.send_response(status)
            self.send_header('Content-Type',ctype);self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        else:super().do_GET()
if __name__=='__main__':
    port=int(os.environ.get('PACKFORM_PORT','8000'));print(f'Packform: http://127.0.0.1:{port}')
    ThreadingHTTPServer(('127.0.0.1',port),Handler).serve_forever()
