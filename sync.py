"""Optional outbound integrations. No account is configured in the application."""
import hashlib
import json
import os
import re
import time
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
           "reminders":{"useDefault":False,"overrides":[{"method":"popup","minutes":n*1440} for n in (30,14,7)]}}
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


def calendar(items,names,state,save):
    keys = ["GOOGLE_"+k for k in ("CLIENT_ID","CLIENT_SECRET","REFRESH_TOKEN","CALENDAR_ID")]
    if not all(os.getenv(key) for key in keys):
        return
    client,secret,refresh,cal = [os.environ[k] for k in keys]
    url = "https://www.googleapis.com/calendar/v3/calendars/"+parse.quote(cal,safe="")+"/events"
    fields = dict(client_id=client, client_secret=secret, refresh_token=refresh, grant_type="refresh_token")
    token = send("https://oauth2.googleapis.com/token",parse.urlencode(fields).encode())["access_token"]
    cache = state.setdefault(hashlib.sha256((cal+refresh).encode()).hexdigest(),{})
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
    url,token = os.getenv("HA_URL","").rstrip("/"), os.getenv("HA_TOKEN")
    if not url or not token:
        return
    if not url.startswith("https://"):
        raise ValueError("Home Assistant requires HTTPS")
    rows = [{"title":names.get(c["petId"],"Household")+" · "+c["title"],"due":c["due"],"days":c["days"]}
            for c in items if c["days"]<=30]
    send(url+"/api/states/sensor.pawprint_care",{"state":str(len(rows)),
         "attributes":{"friendly_name":"Pet care through 30 days","items":rows,"icon":"mdi:paw"}},token)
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


def worker(get_data,root):
    path = root/"integration-state.json"
    def save():
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(state))
        tmp.replace(path)
    while True:
        try:
            backup.snapshot(root)
            data=get_data()
            state=json.loads(path.read_text()) if path.exists() else {}
            if not data["demo"]:
                items=[i for i in data["care"] if not i["snooze"]]
                names={p["id"]:p["name"] for p in data["pets"]}
                for fn in (calendar,home):
                    try:
                        fn(items,names,state,save)
                    except Exception as exc:
                        print(fn.__name__, "sync failed",type(exc).__name__)
        except Exception as exc:
            print("Backup or schedule error",type(exc).__name__)
        time.sleep(900)
