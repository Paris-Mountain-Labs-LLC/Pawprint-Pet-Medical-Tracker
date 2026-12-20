"""Date rules shared by the dashboard, calendar and home automation."""
import calendar
from datetime import date, timedelta


def migrate(db):
    for table, fields in {
        "reminders": {"repeat": "TEXT DEFAULT 'once'", "snooze": "TEXT", "completed": "TEXT", "anchor_day": "INTEGER"},
        "medications": {"active": "INTEGER DEFAULT 1", "refill": "TEXT", "date_alerts": "INTEGER NOT NULL DEFAULT 1"},
    }.items():
        existing = {r[1] for r in db.execute(f"PRAGMA table_info({table})")}
        for name, kind in fields.items():
            if name not in existing:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {name} {kind}")
    db.execute("""CREATE TABLE IF NOT EXISTS care_log (
        id INTEGER PRIMARY KEY, pet_id TEXT REFERENCES pets(id) ON DELETE CASCADE,
        title TEXT, action TEXT, happened TEXT, cost TEXT, note TEXT)""")


def repeat_value(payload):
    value = payload.get("repeat", "once")
    if value not in ("once", "daily", "weekly", "monthly", "yearly"):
        raise ValueError("Invalid interval")
    return value


def advance(due, interval, today, anchor_day=None):
    for n in range(1, 100000):
        if interval in ("daily", "weekly"):
            step = 1 if interval == "daily" else 7
            return due + timedelta(days=step * max(1, (today-due).days // step + 1))
        if interval not in ("monthly", "yearly"):
            raise ValueError("Unknown interval")
        year, month = divmod(due.year*12 + due.month-1 + n*(12 if interval == "yearly" else 1), 12)
        candidate = date(year, month+1, min(anchor_day or due.day, calendar.monthrange(year, month+1)[1]))
        if candidate > today:
            return candidate


def action(db, payload, today):
    db.execute("BEGIN IMMEDIATE")
    kind, ident = payload["action"], payload["id"]
    table = "reminders" if kind in ("complete", "snooze") else "medications"
    row = db.execute(f"SELECT * FROM {table} WHERE id=?", (ident,)).fetchone()
    if not row:
        raise ValueError("Item no longer exists")
    if table == "reminders":
        if row["completed"] or row["due"] != payload["due"]:
            raise ValueError("Reminder changed. Reload first.")
        if kind == "snooze":
            until = (today + timedelta(days=7)).isoformat()
            db.execute("UPDATE reminders SET snooze=? WHERE id=?", (until, ident))
            return
        if row["repeat"] == "once":
            db.execute("UPDATE reminders SET completed=?,snooze=NULL WHERE id=?", (today.isoformat(), ident))
        else:
            original = date.fromisoformat(row["due"])
            anchor = row["anchor_day"] or original.day
            due = advance(original, row["repeat"], today, anchor)
            db.execute("UPDATE reminders SET due=?,anchor_day=?,snooze=NULL WHERE id=?",
                       (due.isoformat(), anchor, ident))
        title = row["title"]
    else:
        if kind in ("retire", "resume"):
            db.execute("UPDATE medications SET active=? WHERE id=?", (int(kind=="resume"), ident))
            return
        if not row["active"] or kind not in ("dose", "refill"):
            raise ValueError("Invalid medication action")
        title = row["name"]
        field = "next" if kind == "dose" else "refill"
        following = payload.get("following")
        if following and date.fromisoformat(following) < today:
            raise ValueError("Choose today or a future date")
        db.execute(f"UPDATE medications SET {field}=? WHERE id=?", (following or None, ident))
    db.execute("INSERT INTO care_log(pet_id,title,action,happened,cost,note) VALUES(?,?,?,?,?,?)",
               (row["pet_id"], title, kind, payload.get("at") or today.isoformat(),
                payload.get("cost",""), payload.get("note","")))


def project(data, today):
    def days(value):
        try:
            return (date.fromisoformat(value) - today).days
        except (TypeError, ValueError):
            return None

    items = []
    def add(key, pet, title, due, time="", snooze=None):
        delta = days(due)
        if delta is None:
            return
        muted = (days(snooze) or 0) > 0
        status = "Snoozed" if muted else "Overdue" if delta < 0 else "Today" if not delta else "Soon" if delta <= 30 else "Upcoming"
        items.append(dict(key=key,petId=pet,title=title,due=due,time=time,days=delta,status=status,snooze=snooze if muted else None))

    data["reminders"] = [r for r in data["reminders"] if not r["completed"]]
    for r in data["reminders"]:
        r["days"] = days(r["due"])
        delta = r["days"]
        r["status"] = ("snoozed" if (days(r["snooze"]) or 0) > 0 else
                       "unknown" if delta is None else "overdue" if delta < 0 else
                       "due" if delta == 0 else "soon" if delta <= 30 else "upcoming")
        add("r-"+r["id"], r["petId"], r["title"], r["due"], snooze=r["snooze"])
    for pet, rows in data["vaccines"].items():
        seen = set()
        for v in sorted(rows, key=lambda x:(x["given"] or "",x["id"]), reverse=True):
            name = " ".join(v["name"].casefold().split())
            delta = days(v["due"])
            v["status"] = ("history" if name in seen else "unknown" if delta is None else
                           "overdue" if delta < 0 else "due" if delta == 0 else
                           "due-soon" if delta <= 30 else "current")
            if name not in seen:
                add(f'v-{v["id"]}', pet, v["name"], v["due"])
            seen.add(name)
        rows.sort(key=lambda x:x["status"]=="history")
    data["retired"] = {}
    for pet, rows in data["meds"].items():
        data["retired"][pet] = [m for m in rows if not m["active"]]
        data["meds"][pet] = [m for m in rows if m["active"]]
        for m in data["meds"][pet]:
            if not m.get("dateAlerts", True):
                continue
            for field, label in [("next","dose"), ("refill","refill")]:
                add(f'{field}-{m["id"]}', pet, m["name"]+" "+label, m[field])
    for v in data["visits"]:
        v["upcoming"] = days(v["date"]) is not None and days(v["date"]) >= 0
        if v["upcoming"]:
            add(f'visit-{v["id"]}',v["petId"],v["title"],v["date"],v["time"])
    data["care"] = sorted(items, key=lambda i:i["due"])
    data["today"] = today.isoformat()
    return data
