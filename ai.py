"""Assistant permissions and atomic changes. Only the app owns database access."""
import hashlib
import json
import re
import secrets
from datetime import date, datetime
import care

MODES = ("off", "read", "review", "auto")
TABLES = {"log_weight":"weight_entries", "log_dose":"care_log",
          "add_appointment":"visits", "add_vet_visit":"records"}


def migrate(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS ai_clients(
          id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, mode TEXT NOT NULL,
          digest TEXT UNIQUE, chip INTEGER NOT NULL DEFAULT 0, last_used INTEGER);
        CREATE TABLE IF NOT EXISTS ai_changes(
          id INTEGER PRIMARY KEY AUTOINCREMENT, client INTEGER NOT NULL REFERENCES ai_clients(id),
          created INTEGER DEFAULT (unixepoch()), tool TEXT, summary TEXT, state TEXT, request TEXT,
          target INTEGER, snapshot TEXT, previous_due TEXT, medication INTEGER, med_state TEXT);
        CREATE INDEX IF NOT EXISTS ai_pending ON ai_changes(state,client);
        CREATE TRIGGER IF NOT EXISTS ai_deleted_log AFTER DELETE ON care_log BEGIN
          UPDATE ai_changes SET target=NULL WHERE tool='log_dose' AND target=OLD.id;
        END;
    """)


def require(condition, message="Check the request fields."):
    if not condition:
        raise ValueError(message)


def text(value, maximum=90, optional=False):
    require(isinstance(value,str) and value.isprintable() and len(value)<=maximum
            and (optional or value.strip()), "Use short single-line text.")
    return value.strip()


def day(value):
    require(isinstance(value,str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}",value),
            "Use YYYY-MM-DD.")
    return date.fromisoformat(value)


def rows(db, query, *args):
    return [dict(r) for r in db.execute(query, args)]


def pet(db, ident):
    result = db.execute("SELECT id,name,weight_unit FROM pets WHERE id=?", (ident,)).fetchone()
    require(result, "Unknown pet. Use list_pets.")
    return dict(result)

def list_pets(db):
    return rows(db, "SELECT id,name,species,breed FROM pets ORDER BY name,id")


def schedule(db, pet_id):
    # Reuse the app's logic for boosters, active prescriptions, snoozes and visits.
    def query(fields):
        return rows(db, "SELECT " + fields + " WHERE pet_id=?", pet_id)
    return care.project({
        "reminders": query("id,pet_id AS petId,title,due,snooze,completed FROM reminders"),
        "meds": {pet_id: query("id,name,dose,freq,next,refill,active FROM medications")},
        "visits": query("pet_id AS petId,id,date,time,title FROM visits"),
        "vaccines": {pet_id: query("id,name,given,due FROM vaccines")},
    }, date.today())


def care_due(db, pet_id, days=30, include_snoozed=False):
    data = schedule(db, pet_id)
    return {"today": data["today"], "items": [
        item for item in data["care"] if item["days"] <= days
        and (include_snoozed or not item["snooze"])]}


def medications(db, pet_id, limit=20, offset=0):
    return {"active": schedule(db, pet_id)["meds"][pet_id],
            "events": rows(db, """SELECT title,action,happened FROM care_log
                WHERE pet_id=? AND action IN ('dose','refill')
                ORDER BY happened DESC,id DESC LIMIT ? OFFSET ?""", pet_id, limit, offset)}


def vaccinations(db, pet_id, history=False):
    return [v for v in schedule(db, pet_id)["vaccines"][pet_id]
            if history or v["status"] != "history"]


def medical_history(db, pet_id, category='all', limit=25, offset=0):
    filters = {"all": "1", "allergies": "lower(type)='allergy'",
               "tests": "lower(type) IN ('lab','test','lab test','imaging','diagnostic')",
               "visits": "lower(type) IN ('wellness','exam','dental','illness','surgery','visit','vet visit','follow-up')"}
    return rows(db, "SELECT date,type,title FROM records WHERE pet_id=? AND " +
                filters[category] + " ORDER BY date DESC,id DESC LIMIT ? OFFSET ?",
                pet_id, limit, offset)


def weight_history(db, pet_id, limit=30, offset=0):
    return {"unit": db.execute("SELECT weight_unit FROM pets WHERE id=?", (pet_id,)).fetchone()[0] or "kg",
            "readings": rows(db, """SELECT entry_date AS date,value FROM weight_entries
                WHERE pet_id=? ORDER BY entry_date DESC,id DESC LIMIT ? OFFSET ?""",
                pet_id, limit, offset)}


def microchip(db, pet_id):
    return rows(db, "SELECT microchip FROM pets WHERE id=?",pet_id)[0]


READS = {f.__name__:f for f in (list_pets,care_due,medications,vaccinations,
                               medical_history,weight_history,microchip)}


def authorize(db, token):
    if not re.fullmatch(r"paw_[a-zA-Z0-9_-]{43}",token):
        raise PermissionError
    client = db.execute("SELECT * FROM ai_clients WHERE digest=? AND mode!='off'",
                        (hashlib.sha256(token.encode()).hexdigest(),)).fetchone()
    if not client:
        raise PermissionError
    return client


def fields(args, required, optional=()):
    require(isinstance(args,dict) and set(required)<=args.keys()<=set(required)|set(optional))


def read(db, tool, args):
    extras = {"care_due":["days","include_snoozed"],"vaccinations":["history"],
              "medications":["limit","offset"], "weight_history":["limit","offset"],
              "medical_history":["category","limit","offset"]}
    fields(args, [] if tool=="list_pets" else ["pet_id"], extras.get(tool,()))
    if "pet_id" in args:
        pet(db,text(args["pet_id"],256))
    for key,low,high in (("days",0,730),("limit",1,100),("offset",0,1000000)):
        if key in args:
            require(type(args[key]) is int and low<=args[key]<=high)
    for key in ("history","include_snoozed"):
        if key in args:
            require(type(args[key]) is bool)
    require(args.get("category","all") in ("all","allergies","visits","tests"))
    return READS[tool](db,**args)


def record(db, table, ident):
    row = db.execute(f"SELECT * FROM {table} WHERE id=?", (ident,)).fetchone()
    return dict(row) if row else None


def fingerprint(row):
    return hashlib.sha256(json.dumps(row,sort_keys=True).encode()).hexdigest()


def plan(db, tool, args, weight_value):
    required, optional = {
        "log_weight":(["weight","unit"],[]),
        "log_dose":(["medication_id"],["next_due"]),
        "add_appointment":(["title","time"],["kind","place"]),
        "add_vet_visit":(["title"],["place"])
    }[tool]
    fields(args, ["pet_id","day"]+required,optional)
    ident = text(args["pet_id"],256)
    profile = pet(db,ident)
    when = args["day"]
    today = date.today()
    require(day(when)<=today or tool=="add_appointment","Cannot log a future event.")
    values = {"pet_id":ident}
    medication = None
    if tool=="log_weight":
        weight, unit = args["weight"],args["unit"]
        require(type(weight) in (int,float) and 0<weight<1000000 and unit in ("kg","lb"))
        amount = weight_value(db,ident,weight,unit)
        values.update(entry_date=when,label=day(when).strftime("%b"),value=amount)
        duplicate = db.execute("SELECT 1 FROM weight_entries WHERE pet_id=? AND entry_date=? AND value=?",
                               (ident,when,amount)).fetchone()
        detail = f"Weight · {weight} {unit} (stored as {amount} {profile['weight_unit'] or 'kg'})"
    elif tool=="log_dose":
        require(day(when)==today,"Use the app for historical doses.")
        mid = args["medication_id"]
        require(type(mid) is int and 0<mid<2**63)
        medication = record(db,"medications",mid)
        require(medication and medication["active"] and medication["pet_id"]==ident,
                "Choose an active medication for this pet.")
        following = args.get("next_due") or medication["next"]
        require(not following or day(following)>today,
                "Ask for the next due date. Do not guess it.")
        values.update(title=medication["name"],action="dose",happened=when,cost="",note="")
        duplicate = db.execute("""SELECT 1 FROM care_log WHERE pet_id=? AND title=? COLLATE NOCASE
             AND action='dose' AND substr(happened,1,10)=?""",(ident,values["title"],when)).fetchone()
        detail = (f"Dose · {values['title']} #{mid} · {medication['dose'] or 'amount unspecified'}"
                  f" · next due {medication['next'] or 'unset'} → {following or 'unset'}")
    else:
        title,place = text(args["title"]),text(args.get("place",""),60,True)
        values.update(date=when,title=title,place=place,total_cost="")
        if tool=="add_appointment":
            clock = text(args["time"],5)
            require(re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]",clock)
                    and datetime.fromisoformat(when+"T"+clock)>datetime.now(),
                    "Use a future appointment and local HH:MM time.")
            kind = args.get("kind","Wellness")
            require(kind in ("Wellness","Dental","Grooming","Follow-up"))
            values.update(time=clock,kind=kind,with_name="",upcoming=1)
            duplicate = db.execute("SELECT 1 FROM visits WHERE pet_id=? AND date=? AND time IN (?,?)",
                (ident,when,clock,datetime.strptime(clock,"%H:%M").strftime("%I:%M %p").lstrip("0"))).fetchone()
            detail = f"Appointment · {clock} · {kind} · {title} {place}"
        else:
            values.update(type="Visit",by_name="",note="",files=0)
            duplicate = db.execute("SELECT 1 FROM records WHERE pet_id=? AND date=? AND title=? COLLATE NOCASE",
                                   (ident,when,title)).fetchone()
            detail = f"Completed visit · {title} {place}"
    require(not duplicate,"Possible duplicate. Check Pawprint before trying again.")
    summary = f"{profile['name']} ({ident}) · {when} · {detail}"
    return values, medication, summary, fingerprint([profile,medication,values])


def apply(db, change_id, tool, args, prepared, state):
    values, med, _, _ = prepared
    table = TABLES[tool]
    if med and args.get("next_due"):
        db.execute("UPDATE medications SET next=? WHERE id=?",(args["next_due"],med["id"]))
    sql = f"INSERT INTO {table}({','.join(values)}) VALUES ({','.join('?' for _ in values)})"
    key = db.execute(sql,tuple(values.values())).lastrowid
    db.execute("""UPDATE ai_changes SET state=?,request=NULL,target=?,snapshot=?,previous_due=?,
               medication=?,med_state=? WHERE id=?""",
               (state,key,fingerprint(record(db,table,key)),med and med["next"],med and med["id"],
                med and fingerprint(record(db,"medications",med["id"])),change_id))


def undo(db, change):
    table = TABLES[change["tool"]]
    key = change["target"]
    row = record(db,table,key)
    require(row and fingerprint(row)==change["snapshot"],"Record changed or removed. Review it in Pawprint.")
    if table=="records":
        require(not db.execute("SELECT 1 FROM record_documents WHERE record_id=?",(key,)).fetchone(),
                "Visit has attachments. Review it in Pawprint.")
    if table=="care_log":
        mid = change["medication"]
        require(fingerprint(record(db,"medications",mid))==change["med_state"] and not db.execute(
            "SELECT 1 FROM care_log WHERE pet_id=? AND title=? AND action='dose' AND id>?",
            (row["pet_id"],row["title"],key)).fetchone(),"Medication or later doses changed. Review in Pawprint.")
        db.execute("UPDATE medications SET next=? WHERE id=?",(change["previous_due"],mid))
    db.execute(f"DELETE FROM {table} WHERE id=?",(key,))
    db.execute("UPDATE ai_changes SET state='undone' WHERE id=?",(change["id"],))


def invoke(db, token, body, weight_value):
    db.execute("BEGIN IMMEDIATE")
    client = authorize(db,token)
    fields(body,["tool","args"])
    tool,args = body["tool"],body["args"]
    require(isinstance(tool,str))
    db.execute("UPDATE ai_clients SET last_used=unixepoch() WHERE id=?",(client["id"],))
    if tool in READS:
        if tool=="microchip" and not client["chip"]:
            raise PermissionError
        return read(db,tool,args)
    require(tool in TABLES,"Unknown action.")
    if client["mode"] not in ("review","auto"):
        raise PermissionError
    prepared = plan(db,tool,args,weight_value)
    summary = prepared[2]
    require(not db.execute("SELECT 1 FROM ai_changes WHERE state='pending' AND summary=?",
                           (summary,)).fetchone(),"Already waiting for review.")
    request = json.dumps([args,prepared[3]])
    key = db.execute("""INSERT INTO ai_changes(client,tool,summary,state,request)
                     VALUES(?,?,?,'pending',?)""",(client["id"],tool,summary,request)).lastrowid
    if client["mode"]=="auto":
        apply(db,key,tool,args,prepared,"automatic")
    return {"saved": client["mode"]=="auto","status":"saved" if client["mode"]=="auto" else "pending",
            "id":key,"summary":summary}


def settings(db):
    return {"clients":rows(db,"SELECT id,name,mode,chip,last_used FROM ai_clients WHERE digest IS NOT NULL"),
            "changes":rows(db,"""SELECT a.id,c.name,a.created,a.summary,a.state FROM ai_changes a
                JOIN ai_clients c ON c.id=a.client WHERE a.state='pending' OR a.id IN
                (SELECT id FROM ai_changes WHERE state!='pending' ORDER BY id DESC LIMIT 100)
                ORDER BY a.state='pending' DESC,a.id DESC""")}


def manage(db, body, weight_value):
    db.execute("BEGIN IMMEDIATE")
    action = body.get("action")
    key = body.get("id")
    if action!="create":
        require(type(key) is int and 0<key<2**63)
    token = None
    if action=="create":
        name = text(body.get("name"),48)
        require(not db.execute("SELECT 1 FROM ai_clients WHERE name=? COLLATE NOCASE AND digest IS NOT NULL",
                               (name,)).fetchone(),"Choose another assistant name.")
        token = "paw_"+secrets.token_urlsafe(32)
        db.execute("INSERT INTO ai_clients(name,mode,digest) VALUES(?,'read',?)",
                   (name,hashlib.sha256(token.encode()).hexdigest()))
    elif action in ("update","revoke"):
        if action=="revoke":
            result = db.execute("UPDATE ai_clients SET digest=NULL,mode='off',chip=0 WHERE id=?",(key,))
        else:
            require(body.get("mode") in MODES and type(body.get("chip")) is bool)
            result = db.execute("UPDATE ai_clients SET mode=?,chip=? WHERE id=? AND digest IS NOT NULL",
                                (body["mode"],body["chip"],key))
        require(result.rowcount,"Assistant unavailable.")
        db.execute("UPDATE ai_changes SET state='cancelled',request=NULL WHERE client=? AND state='pending'",(key,))
    else:
        change = db.execute("SELECT * FROM ai_changes WHERE id=?",(key,)).fetchone()
        require(change,"Unknown request.")
        if action=="undo":
            require(change["state"] in ("automatic","approved"),"Cannot undo this change.")
            undo(db,change)
        else:
            require(change["state"]=="pending" and action in ("approve","reject"),"Request already handled.")
            if action=="reject":
                db.execute("UPDATE ai_changes SET state='rejected',request=NULL WHERE id=?",(key,))
            else:
                require(db.execute("SELECT 1 FROM ai_clients WHERE id=? AND mode='review' AND digest IS NOT NULL",
                                   (change["client"],)).fetchone(),"Access changed.")
                args,stamp = json.loads(change["request"])
                prepared = plan(db,change["tool"],args,weight_value)
                require(prepared[3]==stamp,"Details changed. Reject this request and ask again.")
                apply(db,key,change["tool"],args,prepared,"approved")
    return {**settings(db),"token":token}
