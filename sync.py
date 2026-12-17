"""Optional outbound integrations. No account is configured in the application."""
import hashlib
import json
import os
import re
import time
import threading
import uuid
from datetime import date, datetime, timedelta
from urllib import request, parse, error
from zoneinfo import ZoneInfo
import backup


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def send(url, data, token=None, method="POST"):
    form = isinstance(data,bytes)
    headers = {"Content-Type": "application/x-www-form-urlencoded" if form else "application/json"}
    if token:
        headers["Authorization"] = "Bearer "+token
    body = data if form or data is None else json.dumps(data).encode()
    req = request.Request(url, data=body, headers=headers, method=method)
    with request.build_opener(NoRedirect).open(req,timeout=12) as result:
        return json.loads(result.read() or b"{}")


def event(item, names):
    day = date.fromisoformat(item["due"])
    obj = {"summary":names.get(item["petId"],"Household")+" · "+item["title"],
           "start":{"date":str(day)}, "end":{"date":str(day+timedelta(days=1))},
           "reminders":{"useDefault":False,"overrides":[{"method":"popup","minutes":n*1440} for n in (28,14,7)]}}
    if item.get("time"):
        for fmt in ("%H:%M","%I:%M %p"):
            try:
                clock = datetime.strptime(item["time"],fmt).time()
                break
            except ValueError:
                continue
        else:
            return obj
        zone = ZoneInfo(os.getenv("TZ","America/New_York"))
        start = datetime.combine(day,clock,tzinfo=zone)
        obj.update(start={"dateTime":start.isoformat()},end={"dateTime":(start+timedelta(hours=1)).isoformat()})
    return obj


SERVICES = {
    "google": ("GOOGLE_CALENDAR_MODE", ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
                                       "GOOGLE_REFRESH_TOKEN", "GOOGLE_CALENDAR_ID")),
    "home": ("HA_MODE", ("HA_URL", "HA_TOKEN")),
}
test_lock = threading.Lock()


def mode(service):
    flag, keys = SERVICES[service]
    value = os.getenv(flag, "off")
    if os.getenv("DEMO") == "1" or value not in ("test", "sync"):
        return "off"
    if not all(os.getenv(k, "").strip() for k in keys):
        return "incomplete"
    if service == "home":
        try:
            url = parse.urlsplit(os.environ["HA_URL"])
            if (url.scheme != "https" or not url.hostname or url.username is not None
                    or url.query or url.fragment):
                return "incomplete"
        except ValueError:
            return "incomplete"
    return value


def google_connection():
    keys = SERVICES["google"][1]
    client,secret,refresh,cal = [os.environ[k] for k in keys]
    url = "https://www.googleapis.com/calendar/v3/calendars/"+parse.quote(cal,safe="")+"/events"
    fields = dict(client_id=client, client_secret=secret, refresh_token=refresh, grant_type="refresh_token")
    token = send("https://oauth2.googleapis.com/token",parse.urlencode(fields).encode())["access_token"]
    return url, token, hashlib.sha256(("calendar:"+cal).encode()).hexdigest()


def calendar(items,names,state,save):
    if mode("google") != "sync":
        return
    url,token,account = google_connection()
    # Preserve tracked events when the same calendar is reauthorized.
    legacy = hashlib.sha256((os.environ["GOOGLE_CALENDAR_ID"]+os.environ["GOOGLE_REFRESH_TOKEN"]).encode()).hexdigest()
    if legacy in state and account not in state:
        state[account] = state.pop(legacy)
        save()
    cache = state.setdefault(account,{})
    pending = set(cache)
    for item in items:
        key = item["key"]
        pending.discard(key)
        body = event(item,names)
        digest = hashlib.sha256(json.dumps(body,sort_keys=True).encode()).hexdigest()
        if cache.get(key,{}).get("digest")==digest:
            continue
        if key not in cache:
            cache[key] = {"id": uuid.uuid4().hex}
            save()
        eid = cache[key]["id"]
        target = url+"/"+eid
        if "digest" in cache[key]:
            send(target,body,token,"PATCH")
        else:
            try:
                send(url,dict(body,id=eid),token)
            except error.HTTPError as exc:
                if exc.code!=409:
                    raise
                send(target,body,token,"PATCH")
        cache[key]["digest"]=digest
        save()
    for key in pending:
        try:
            send(url+"/"+cache[key]["id"],None,token,"DELETE")
        except error.HTTPError as exc:
            if exc.code not in (404,410):
                raise
        del cache[key]
        save()


def home(items,names,state,save):
    if mode("home") != "sync":
        return
    url,token = os.environ["HA_URL"].rstrip("/"), os.environ["HA_TOKEN"]
    if not url or not token:
        return
    if not url.startswith("https://"):
        raise ValueError("Home Assistant requires HTTPS")
    rows = [{"title":names.get(c["petId"],"Household")+" · "+c["title"],"due":c["due"],"days":c["days"]}
            for c in items if c["days"]<=30]
    send(url+"/api/states/sensor.pawprint_care",{"state":str(len(rows)),
         "attributes":{"friendly_name":"Pawprint Pet Care · Overdue and Next 30 Days","items":rows,"icon":"mdi:paw"}},token)
    service = os.getenv("HA_NOTIFY","")
    if not re.fullmatch("[a-z0-9_]+",service):
        return
    today = str(date.today())
    sent = state.setdefault("notifications",{})
    for row in rows:
        key = hashlib.sha256(json.dumps(row).encode()).hexdigest()
        if row["days"] in (30,14,7) and sent.get(key)!=today:
            send(url+"/api/services/notify/"+service,{"title":"Upcoming pet care","message":row["title"]+" · "+row["due"]},token)
            sent[key]=today
            save()


_run_lock = threading.Lock()
_status_lock = threading.Lock()
_status = {}
_next_check = None


def status():
    with _status_lock:
        return {key:dict(_status.get(key, {}), nextCheck=_next_check)
                for key in SERVICES if mode(key) == "sync"}


def run_sync(get_data, root, requested=None):
    if not _run_lock.acquire(blocking=False):
        return False
    try:
        path = root/"integration-state.json"
        def save():
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(state))
            tmp.replace(path)
        for key, fn in (("google",calendar),("home",home)):
            if mode(key)!="sync" or (requested and key!=requested):
                continue
            with _status_lock:
                row=_status.setdefault(key,{})
                row.update(running=True)
            try:
                data=get_data()
                if data["demo"]:
                    continue
                items=[i for i in data["care"] if not i["snooze"]]
                names={p["id"]:p["name"] for p in data["pets"]}
                state=json.loads(path.read_text()) if path.exists() else {}
                fn(items,names,state,save)
                count=len(items) if key=="google" else sum(i["days"]<=30 for i in items)
                with _status_lock:
                    row.update(lastSuccess=int(time.time()),count=count,error=None)
            except Exception as exc:
                auth=getattr(exc,"code",None) in (401,403) or (key=="google" and getattr(exc,"code",None)==400)
                message=("Check authorization and permissions in the setup guide, then retry." if auth else
                         "Check the service address and network, then retry." if isinstance(exc,(error.URLError,TimeoutError)) else
                         "Check service availability and local storage, then retry.")
                with _status_lock:
                    row.update(error=message)
                print(key,"sync failed",type(exc).__name__)
            finally:
                with _status_lock:
                    row.update(running=False)
        return True
    finally:
        _run_lock.release()


def worker(get_data,root):
    global _next_check
    while True:
        try:
            backup.snapshot(root)
        except Exception as exc:
            print("Backup failed",type(exc).__name__)
        while not run_sync(get_data,root):
            time.sleep(1)
        with _status_lock:
            _next_check=int(time.time())+900
        time.sleep(900)


def connection_test(service):
    """One disposable record, independent of the household schedule and sync cache."""
    if service not in SERVICES or mode(service) not in ("test","sync"):
        return False, "Testing is off or setup is incomplete."
    if not test_lock.acquire(blocking=False):
        return False, "Another test is running. Try again shortly."
    try:
        return _probe(service)
    except Exception:
        # Never expose URLs, provider responses, or tokens to the browser.
        return False, "Could not connect. Check credentials, permissions and network access."
    finally:
        test_lock.release()


def _probe(service):
    ident = uuid.uuid4().hex
    google = service == "google"
    if google:
        url, token, _ = google_connection()
        target = url + "/" + ident
        item = dict(petId="sample", title="Connection test "+ident[:8],
                    due=str(date.today()+timedelta(days=60)))
        payload = event(item, {"sample":"Pawprint"})
        payload.update(id=ident, visibility="private", transparency="transparent")
        field, updated = "summary", payload["summary"]+" (verified)"
        label = payload["summary"]
    else:
        label = "sensor.pawprint_test_"+ident
        target = url = os.environ["HA_URL"].rstrip("/")+"/api/states/"+label
        token = os.environ["HA_TOKEN"]
        payload = {"state":"1","attributes":{"friendly_name":"Pawprint connection test",
                   "items":[{"title":"Sample care","days":7,"due":str(date.today()+timedelta(days=7))}]}}
        field, updated = "state", "0"
    def missing():
        try:
            record = send(target,None,token,"GET")
            return google and record.get("status") == "cancelled"
        except error.HTTPError as exc:
            exc.close()
            if exc.code in (404,410):
                return True
            raise
    if not missing():
        return False, "Unexpected existing record. Nothing was changed."
    passed = created = False
    try:
        send(url,payload,token)
        created = True
        if send(target,None,token,"GET").get(field) == payload[field]:
            change = {"summary":updated} if google else {"state":updated,"attributes":{"items":[]}}
            send(target,change,token,"PATCH" if google else "POST")
            passed = send(target,None,token,"GET").get(field) == updated
    except error.HTTPError as exc:
        if not created and exc.code == 409:
            return False, "Record conflict. Run the test again."
    except Exception:
        pass
    try:
        if created or not missing():
            try:
                send(target,None,token,"DELETE")
            except error.HTTPError as exc:
                if exc.code not in (404,410):
                    raise
        if not missing():
            raise ValueError
    except Exception:
        return False, "Could not confirm cleanup. Check for "+label+"."
    if not passed:
        return False, "Write or read failed. Check permissions. No active test record remains."
    return True, "Created, read, updated and removed the sample record."
