"""Single runtime for JSON, public HTML, shares and sitemap."""
from http.server import BaseHTTPRequestHandler
from lib.genrank_service import get_data
from lib.catalog import render, route
class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload=get_data()
        status,ctype,body=render(route(self.path),payload)
        # Do not create a fresh CDN lifetime when serving a nearly-expired server cache.
        ttl=int(payload.get('remaining_seconds',payload['cache_seconds']))
        self.send_response(status)
        self.send_header('Content-Type',ctype)
        self.send_header('Cache-Control',f'public, max-age=0, s-maxage={ttl}')
        self.send_header('Vercel-CDN-Cache-Control',f'public, s-maxage={ttl}')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
