"""Local setup only. Excluded from the image. Never pass secrets on the command line."""
import base64
import getpass
import hashlib
import json
import os
import re
import secrets
import sys
import tempfile
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

import sync

SCOPE = "https://www.googleapis.com/auth/calendar.app.created"


def receive(client_id, challenge):
    nonce = secrets.token_urlsafe(32)

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            url = urlsplit(self.path)
            args = parse_qs(url.query)
            if url.path != "/callback" or args.get("state") != [nonce]:
                self.send_error(400)
                return
            self.server.code = args.get("code", [""])[0]
            self.send_response(200)
            self.send_header("Content-Type","text/html")
            self.send_header("Cache-Control","no-store")
            self.send_header("Referrer-Policy","no-referrer")
            self.end_headers()
            self.wfile.write(b'<script>history.replaceState(null,"","/")</script>'
                             b'Pawprint Pet Medical Tracker. Return to Terminal to see the result.')

    with HTTPServer(("127.0.0.1",0),Callback) as server:
        redirect = f"http://127.0.0.1:{server.server_port}/callback"
        server.timeout = 2
        server.code = None
        params = dict(client_id=client_id,redirect_uri=redirect,response_type="code",
                      scope=SCOPE,access_type="offline",prompt="consent",state=nonce,
                      code_challenge=challenge,code_challenge_method="S256")
        print("Approve the Pawprint calendar request in your browser.")
        if not webbrowser.open("https://accounts.google.com/o/oauth2/v2/auth?"+urlencode(params)):
            raise RuntimeError("Browser unavailable")
        end = time.monotonic()+300
        while server.code is None and time.monotonic()<end:
            server.handle_request()
        if not server.code:
            raise TimeoutError
        return redirect,server.code


def google(path, calendar_id=None):
    client = json.loads(path.read_text())["installed"]
    client_id = client["client_id"]
    if not client_id.endswith(".apps.googleusercontent.com"):
        raise ValueError
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    redirect, code = receive(client_id, challenge)
    fields = dict(client_id=client_id,client_secret=client["client_secret"],code=code,
                  redirect_uri=redirect,code_verifier=verifier,grant_type="authorization_code")
    response = sync.send("https://oauth2.googleapis.com/token",urlencode(fields).encode())
    refresh = response["refresh_token"]
    if SCOPE not in response.get("scope",SCOPE).split():
        raise PermissionError
    if not calendar_id:
        calendar_id = sync.send("https://www.googleapis.com/calendar/v3/calendars",
                                {"summary":"Pawprint Pet Care"},response["access_token"])["id"]
    return dict(GOOGLE_CLIENT_ID=client_id,GOOGLE_CLIENT_SECRET=client["client_secret"],
                GOOGLE_REFRESH_TOKEN=refresh,GOOGLE_CALENDAR_ID=calendar_id,GOOGLE_CALENDAR_MODE="test")


def home(url=None):
    url = (url or input("Home Assistant HTTPS address: ")).strip().rstrip("/")
    parsed = urlsplit(url)
    if (parsed.scheme!="https" or not parsed.hostname or parsed.username is not None or
            parsed.query or parsed.fragment or any(ch.isspace() for ch in url)):
        raise ValueError
    if not sys.stdin.isatty():
        raise RuntimeError
    token = getpass.getpass("Pawprint long-lived access token (hidden): ").strip()
    if not token:
        raise ValueError
    settings = dict(HA_URL=url,HA_TOKEN=token,HA_MODE="test")
    if __name__=="__main__":
        notify = input("Optional notification service after notify. (Enter to skip): ").strip()
        if notify and not re.fullmatch("[a-z0-9_]+",notify):
            raise ValueError
        settings["HA_NOTIFY"] = notify
    return settings


def read_values(path):
    if path.is_symlink():
        raise ValueError
    if not path.exists():
        return {}
    return {k:v.strip().strip("'") for k,_,v in (line.partition("=") for line in
            path.read_text().splitlines() if "=" in line and not line.startswith("#"))}


def save(path, settings):
    if path.is_symlink():
        raise ValueError
    current = path.read_text() if path.exists() else ""
    lines = [line for line in current.splitlines() if line.partition("=")[0].strip() not in settings]
    for key,value in settings.items():
        if not re.fullmatch("[A-Z_]+",key) or any(x in value for x in ("'", "\n","\r","\x00","\\")):
            raise ValueError
        lines.append(key+"="+(value if key.endswith("_MODE") else "'"+value+"'"))
    with tempfile.NamedTemporaryFile(dir=path.parent,mode="w",prefix=".env-",delete=False) as f:
        f.write("\n".join(lines)+"\n")
    try:
        os.replace(f.name,path)
    finally:
        Path(f.name).unlink(missing_ok=True)


if __name__=="__main__":
    os.umask(0o077)
    if sys.argv[1:] not in (["google"],["home"]):
        sys.exit("Run python3 connect.py google or python3 connect.py home")
    dest = Path(__file__).resolve().with_name("private.env")
    try:
        existing = read_values(dest)
        if sys.argv[1]=="google":
            source=Path.home()/"Downloads/pawprint-google.json"
            if not source.is_file():
                sys.exit("Save the Google Desktop client file as ~/Downloads/pawprint-google.json first.")
            settings=google(source,existing.get("GOOGLE_CALENDAR_ID"))
        else:
            settings=home()
        save(dest,settings)
    except Exception as exc:
        sys.exit("Setup stopped ("+type(exc).__name__+"). Review the setup guide and try again.")
    print("Saved in test mode. Recreate your existing Compose service and select Test connection.")
