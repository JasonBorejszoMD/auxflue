from http.server import BaseHTTPRequestHandler
from db import query_user
from config.settings import SIGNING_KEY

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        user = query_user(self.path.split("id=")[-1])
        self.wfile.write(str(user).encode())
