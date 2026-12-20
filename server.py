import secrets
import math
from contextlib import nullcontext
import care
import document_ocr
import ai
import sync
import re
import base64
import hmac
import json
import mimetypes
import os
import sqlite3
import uuid
from datetime import date, datetime, timezone
from email import policy
from email.parser import BytesParser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse


VERSION = "v0.2.2"
RELEASES_URL = "https://api.github.com/repos/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/releases?per_page=100"


def version_key(tag):
    match = re.fullmatch(r"v(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-beta\.(\d{1,6}))?", tag)
    if match:
        major, minor, patch, beta = match.groups()
        return (int(major), int(minor), int(patch), beta is None, int(beta or 0))


def update_status(releases, installed=VERSION):
    current = version_key(installed)
    candidates = {}
    for release in releases:
        tag = release.get("tag_name", "")
        key = version_key(tag)
        if not key or release.get("draft"):
            continue
        if current[3] and (not key[3] or release.get("prerelease")):
            continue
        candidates[key] = tag
    latest = max(candidates, default=None)
    return {"latest": candidates.get(latest), "available": bool(latest and latest > current)}


ROOT = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("DATA_DIR", ROOT / "data"))
DB_PATH = DATA_DIR / "pet_tracker.sqlite3"
DEMO = os.getenv("DEMO") == "1"
UPLOAD_DIR = DATA_DIR / "uploads"
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
AUTH_USER = os.environ.get("PET_TRACKER_USER", "")
AUTH_PASSWORD = os.environ.get("PET_TRACKER_PASSWORD", "")
AUTH_REALM = os.environ.get("PET_TRACKER_AUTH_REALM", "Pet Medical Tracker")


from contextlib import contextmanager

@contextmanager
def connect():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def slug(value):
    base = "".join(ch.lower() if ch.isalnum() else "-" for ch in value).strip("-")
    base = "-".join(part for part in base.split("-") if part)
    return base or uuid.uuid4().hex[:8]


def format_size(size):
    if size is None:
        return "Local file"
    if size >= 1024 * 1024:
        return f"{size / (1024 * 1024):.1f} MB"
    if size >= 1024:
        return f"{size / 1024:.0f} KB"
    return f"{size} B"


def document_kind(filename, mime_type):
    mime_type = mime_type or ""
    suffix = Path(filename or "").suffix.lower()
    if mime_type.startswith("image/") or suffix in (".jpg", ".jpeg", ".png", ".gif", ".webp"):
        return "Image"
    if mime_type == "application/pdf" or suffix == ".pdf":
        return "PDF"
    return "File"


def document_file_url(doc_id):
    return f"/api/documents/{doc_id}/file"


def upload_url(file_path):
    if not file_path or not file_path.startswith("uploads/"):
        return "illustration.png"
    return "/api/uploads/" + Path(file_path).name


def calculate_age(dob):
    if not dob:
        return ""
    born = date.fromisoformat(dob)
    today = date.today()
    years = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    if years <= 0:
        months = max(1, (today.year - born.year) * 12 + today.month - born.month)
        return f"{months} month{'s' if months != 1 else ''}"
    return f"{years} year{'s' if years != 1 else ''}"


class UploadedFile:
    def __init__(self, filename, content_type, data):
        self.filename = filename
        self.type = content_type
        self.file = BytesIO(data)


class MultipartForm:
    def __init__(self):
        self.fields = {}
        self.files = {}

    def add_field(self, name, value):
        self.fields.setdefault(name, []).append(value)

    def add_file(self, name, uploaded_file):
        self.files[name] = uploaded_file

    def getfirst(self, name, default=None):
        values = self.fields.get(name)
        if values:
            return values[0]
        return default

    def __contains__(self, name):
        return name in self.fields or name in self.files

    def __getitem__(self, name):
        if name in self.files:
            return self.files[name]
        return self.fields[name][0]


def parse_multipart(headers, body):
    content_type = headers.get("Content-Type", "")
    message = BytesParser(policy=policy.default).parsebytes(
        f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8") + body
    )
    form = MultipartForm()
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        filename = part.get_filename()
        payload = part.get_payload(decode=True) or b""
        if filename:
            form.add_file(name, UploadedFile(filename, part.get_content_type(), payload))
        else:
            charset = part.get_content_charset() or "utf-8"
            form.add_field(name, payload.decode(charset, errors="replace"))
    return form


def init_db():
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS household (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              name TEXT NOT NULL,
              label TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS first_setup (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              pet_id TEXT NOT NULL,
              step INTEGER NOT NULL CHECK (step BETWEEN 0 AND 4),
              status TEXT NOT NULL CHECK (status IN ('active','paused','done'))
            );
            CREATE TABLE IF NOT EXISTS pets (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              species TEXT NOT NULL,
              breed TEXT,
              sex TEXT,
              altered TEXT,
              color TEXT,
              dob TEXT,
              photo TEXT,
              accent TEXT,
              microchip TEXT,
              license TEXT,
              weight_unit TEXT DEFAULT 'kg',
              weight_min REAL,
              weight_max REAL,
              vet_id TEXT,
              insurance TEXT,
              bio TEXT
            );
            CREATE TABLE IF NOT EXISTS weight_entries (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
              entry_date TEXT NOT NULL,
              label TEXT NOT NULL,
              value REAL NOT NULL,
              note TEXT
            );
            CREATE TABLE IF NOT EXISTS reminders (
              id TEXT PRIMARY KEY,
              pet_id TEXT REFERENCES pets(id) ON DELETE CASCADE,
              kind TEXT,
              title TEXT NOT NULL,
              detail TEXT,
              due TEXT,
              status TEXT,
              days INTEGER
            );
            CREATE TABLE IF NOT EXISTS vaccines (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
              name TEXT NOT NULL,
              type TEXT,
              given TEXT,
              due TEXT,
              status TEXT,
              by_name TEXT
            );
            CREATE TABLE IF NOT EXISTS medications (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
              name TEXT NOT NULL,
              purpose TEXT,
              dose TEXT,
              freq TEXT,
              next TEXT,
              color TEXT,
              cost TEXT
            );
            CREATE TABLE IF NOT EXISTS food (
              pet_id TEXT PRIMARY KEY REFERENCES pets(id) ON DELETE CASCADE,
              brand TEXT,
              product TEXT,
              type TEXT,
              amount TEXT,
              schedule TEXT,
              calories TEXT,
              treats TEXT,
              notes TEXT
            );
            CREATE TABLE IF NOT EXISTS records (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
              date TEXT,
              type TEXT,
              title TEXT NOT NULL,
              by_name TEXT,
              place TEXT,
              note TEXT,
              files INTEGER DEFAULT 0,
              total_cost TEXT
            );
            CREATE TABLE IF NOT EXISTS documents (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
              name TEXT NOT NULL,
              kind TEXT,
              date TEXT,
              size TEXT,
              tag TEXT,
              file_path TEXT,
              mime_type TEXT,
              original_name TEXT
            );
            CREATE TABLE IF NOT EXISTS vets (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              contact TEXT,
              role TEXT,
              phone TEXT,
              email TEXT,
              address TEXT,
              hours TEXT,
              primary_flag INTEGER DEFAULT 0,
              emergency_flag INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS visits (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              date TEXT,
              time TEXT,
              title TEXT NOT NULL,
              pet_id TEXT REFERENCES pets(id) ON DELETE CASCADE,
              with_name TEXT,
              place TEXT,
              kind TEXT,
              upcoming INTEGER DEFAULT 1,
              total_cost TEXT
            );
            """
        )
        existing = {row["name"] for row in conn.execute("PRAGMA table_info(documents)").fetchall()}
        for column, ddl in {
            "file_path": "ALTER TABLE documents ADD COLUMN file_path TEXT",
            "mime_type": "ALTER TABLE documents ADD COLUMN mime_type TEXT",
            "original_name": "ALTER TABLE documents ADD COLUMN original_name TEXT",
            "reviewed_at": "ALTER TABLE documents ADD COLUMN reviewed_at TEXT",
            "reviewed_entries": "ALTER TABLE documents ADD COLUMN reviewed_entries TEXT NOT NULL DEFAULT '[]'",
        }.items():
            if column not in existing:
                conn.execute(ddl)
        existing = {row["name"] for row in conn.execute("PRAGMA table_info(medications)").fetchall()}
        if "cost" not in existing:
            conn.execute("ALTER TABLE medications ADD COLUMN cost TEXT")
        existing = {row["name"] for row in conn.execute("PRAGMA table_info(records)").fetchall()}
        if "total_cost" not in existing:
            conn.execute("ALTER TABLE records ADD COLUMN total_cost TEXT")
        existing = {row["name"] for row in conn.execute("PRAGMA table_info(visits)").fetchall()}
        if "total_cost" not in existing:
            conn.execute("ALTER TABLE visits ADD COLUMN total_cost TEXT")
        conn.execute("""CREATE TABLE IF NOT EXISTS record_documents (
            record_id INTEGER REFERENCES records(id) ON DELETE CASCADE,
            document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
            PRIMARY KEY(record_id,document_id))""")
        care.migrate(conn)
        ai.migrate(conn)
        if not conn.execute("SELECT 1 FROM household").fetchone():
            conn.execute("INSERT INTO household VALUES (1,'Friend','My household')")
            if DEMO and not conn.execute("SELECT 1 FROM pets").fetchone():
                from datetime import timedelta
                day = lambda n: (date.today()+timedelta(days=n)).isoformat()
                for key,species in [("pip","Dog"),("miso","Cat")]:
                    conn.execute("INSERT INTO pets(id,name,species,breed,photo,accent,dob,weight_unit) VALUES(?,?,?,?,?,?,?,?)",
                                 (key,key.title(),species,"Mixed breed","illustration.png","#EC6A4D",day(-1000),"kg"))
                    conn.execute("INSERT INTO food(pet_id) VALUES(?)",(key,))
                conn.execute("INSERT INTO reminders(id,pet_id,kind,title,due,repeat) VALUES('demo','pip','visit','Book wellness exam',?,'yearly')",(day(-1),))
                conn.execute("INSERT INTO vaccines(pet_id,name,given,due) VALUES('miso','Sample vaccine',?,?)",(day(-335),day(30)))
                conn.execute("INSERT INTO medications(pet_id,name,dose,next,refill,color,cost) VALUES('pip','Sample medication','Demo',?,?, '#EC6A4D','$12')",(day(0),day(14)))
                conn.execute("INSERT INTO visits(pet_id,title,date,time,upcoming,kind) VALUES('miso','Checkup',?,'10:00',1,'visit')",(day(7),))


def group(rows, key):
    out = {}
    for row in rows:
        item = dict(row)
        pet_id = item.pop(key)
        out.setdefault(pet_id, []).append(item)
    return out


def get_data():
    with connect() as conn:
        household = dict(conn.execute("SELECT name, label FROM household WHERE id = 1").fetchone())
        weight_rows = conn.execute("SELECT pet_id, id, entry_date AS date, label AS m, value AS v, note FROM weight_entries ORDER BY entry_date, id").fetchall()
        weights = group(weight_rows, "pet_id")
        pets = []
        for row in conn.execute("SELECT * FROM pets ORDER BY rowid").fetchall():
            pet = dict(row)
            pet["photo"] = upload_url(pet["photo"])
            pet["ageText"] = calculate_age(pet["dob"])
            pet["weightUnit"] = pet.pop("weight_unit")
            pet["weightRange"] = [pet.pop("weight_min"), pet.pop("weight_max")]
            pet["vetId"] = pet.pop("vet_id")
            pet["insurance"] = json.loads(pet["insurance"]) if pet["insurance"] else None
            latest = weights.get(pet["id"], [])
            # Preview and display use the same rounding, while storage keeps precision.
            source = pet["weightUnit"] or "kg"
            target = "lb" if source == "kg" else "kg"
            pet["weightPreview"] = {
                "unit": target,
                "latest": display_weight(convert_weight(latest[-1]["v"], target)) if latest else None,
                "range": [display_weight(convert_weight(v, target)) for v in pet["weightRange"]],
                "count": len(latest),
            }
            for entry in latest:
                entry["v"] = display_weight(entry["v"])
            pet["weightRange"] = [display_weight(v) for v in pet["weightRange"]]
            pet["weight"] = latest[-1]["v"] if latest else None
            pets.append(pet)
        reminders = []
        for row in conn.execute("SELECT * FROM reminders ORDER BY due").fetchall():
            item = dict(row)
            item["petId"] = item.pop("pet_id")
            reminders.append(item)
        visits = []
        for row in conn.execute("SELECT * FROM visits ORDER BY date").fetchall():
            item = {k: row[k] for k in row.keys() if k not in ("with_name", "upcoming", "pet_id", "total_cost")}
            item["petId"] = row["pet_id"]
            item["with"] = row["with_name"]
            item["upcoming"] = bool(row["upcoming"])
            item["totalCost"] = row["total_cost"] if "total_cost" in row.keys() else ""
            visits.append(item)
        records = group(conn.execute("SELECT pet_id, id, date, type, title, by_name AS by, place, note, files, total_cost AS totalCost FROM records ORDER BY date DESC").fetchall(), "pet_id")
        links = {}
        for row in conn.execute("SELECT record_id, document_id FROM record_documents"):
            links.setdefault(row["record_id"], []).append(row["document_id"])
        for rows in records.values():
            for record in rows:
                record["documentIds"] = links.get(record["id"], [])
                record["files"] = len(record["documentIds"])
        documents = group(conn.execute("SELECT pet_id,id,name,kind,date,size,tag,file_path AS filePath,mime_type AS mimeType,original_name AS originalName,reviewed_at AS reviewedAt,reviewed_entries FROM documents ORDER BY date DESC").fetchall(), "pet_id")
        for items in documents.values():
            for d in items:
                d["reviewedEntries"] = json.loads(d.pop("reviewed_entries") or "[]")
        return care.project({
            "demo": DEMO,
            "version": VERSION,
            "timeZone": os.getenv("TZ") or None,
            "log": [dict(r) for r in conn.execute("SELECT * FROM care_log ORDER BY id DESC")],
            "household": household,
            "pets": pets,
            "weight": weights,
            "reminders": reminders,
            "vaccines": group(conn.execute("SELECT pet_id, id, name, type, given, due, status, by_name AS by FROM vaccines ORDER BY due").fetchall(), "pet_id"),
            "meds": group(conn.execute("SELECT pet_id, id, name, purpose, dose, freq, next, color, cost, active, refill, date_alerts AS dateAlerts FROM medications ORDER BY id").fetchall(), "pet_id"),
            "food": {r["pet_id"]: {k: r[k] for k in r.keys() if k != "pet_id"} for r in conn.execute("SELECT * FROM food").fetchall()},
            "records": records,
            "documents": documents,
            "vets": [
                {**{k: r[k] for k in r.keys() if k not in ("primary_flag", "emergency_flag")}, "primary": bool(r["primary_flag"]), "emergency": bool(r["emergency_flag"])}
                for r in conn.execute("SELECT * FROM vets ORDER BY emergency_flag DESC, primary_flag DESC, name").fetchall()
            ],
            "visits": visits,
        }, date.today())


def unit(value):
    if value not in ("kg", "lb"):
        raise ValueError("Choose kg or lb.")
    return value


def display_weight(value):
    return None if value is None else round(value, 2)


def convert_weight(value, target):
    if value is None:
        return None
    return value * 0.45359237 if target == "kg" else value / 0.45359237


def change_profile_unit(conn, pet_id, target, expected):
    # Called within the profile update transaction, after acquiring its write lock.
    row = conn.execute("SELECT weight_unit,weight_min,weight_max FROM pets WHERE id=?", (pet_id,)).fetchone()
    if not row or unit(expected) != (row[0] or "kg"):
        raise ValueError("The weight unit changed. Refresh and reopen this profile.")
    if unit(target) == expected:
        return
    rows = conn.execute("SELECT id,value FROM weight_entries WHERE pet_id=?", (pet_id,)).fetchall()
    values = [(convert_weight(r[1],target), r[0]) for r in rows]
    if any(not math.isfinite(v) or display_weight(v) <= 0 for v, _ in values):
        raise ValueError("A reading cannot be shown in this unit. Check the weight log.")
    conn.executemany("UPDATE weight_entries SET value=? WHERE id=?", values)
    conn.execute("UPDATE pets SET weight_unit=?,weight_min=?,weight_max=? WHERE id=?",
                 (target, convert_weight(row[1],target), convert_weight(row[2],target), pet_id))


def weight_value(conn, pet_id, value, source):
    pet = conn.execute("SELECT weight_unit FROM pets WHERE id=?", (pet_id,)).fetchone()
    if not pet:
        raise ValueError("Choose a pet.")
    target = unit(pet[0] or "kg")
    amount = float(value)
    if not math.isfinite(amount) or amount <= 0:
        raise ValueError("Enter a positive weight.")
    if source and unit(source) != target:
        amount = display_weight(convert_weight(amount, target))
        if not amount:
            raise ValueError("Weight is too small for the profile unit.")
    return amount


def assign_vet(conn, pet_id, vet_id):
    if vet_id and not conn.execute("SELECT 1 FROM vets WHERE id=?", (vet_id,)).fetchone():
        raise ValueError("Choose an existing vet.")
    if not conn.execute("UPDATE pets SET vet_id=? WHERE id=?", (vet_id or None, pet_id)).rowcount:
        raise ValueError("Choose an existing pet.")


def assign_pets(conn, vet_id, payload):
    if "assignedPets" not in payload:
        return
    conn.execute("UPDATE pets SET vet_id=NULL WHERE vet_id=?", (vet_id,))
    for pet_id in payload["assignedPets"]:
        assign_vet(conn, pet_id, vet_id)


def write_record(conn, payload, record_id=None, form=None, created=None):
    pet_id = payload["petId"]
    args = (pet_id, payload.get("date"), payload.get("type"), payload.get("title"),
            payload.get("by"), payload.get("place"), payload.get("note"), payload.get("totalCost", ""))
    if record_id is None:
        record_id = conn.execute("INSERT INTO records (pet_id,date,type,title,by_name,place,note,total_cost,files) VALUES (?,?,?,?,?,?,?,?,0)", args).lastrowid
    elif not conn.execute("UPDATE records SET pet_id=?,date=?,type=?,title=?,by_name=?,place=?,note=?,total_cost=? WHERE id=? AND pet_id=?", (*args,record_id,pet_id)).rowcount:
        raise ValueError("Record or pet changed. Reload and try again.")
    if "documentIds" not in payload:
        return
    docs = set(int(value) for value in payload["documentIds"])
    for doc in docs:
        if not conn.execute("SELECT 1 FROM documents WHERE id=? AND pet_id=? AND file_path IS NOT NULL", (doc,pet_id)).fetchone():
            raise ValueError("Choose documents belonging to this pet.")
    upload_id = None
    if form and "file" in form.files and form.files["file"].filename:
        upload_id = save_document_upload(form, conn, created)
        docs.add(upload_id)
    conn.execute("DELETE FROM record_documents WHERE record_id=?", (record_id,))
    conn.executemany("INSERT INTO record_documents VALUES (?,?)", [(record_id,doc) for doc in docs])
    return upload_id


def save_record_form(form, record_id=None):
    payload = {name:form.getfirst(name) for name in form.fields}
    payload["documentIds"] = form.fields.get("documentIds", [])
    created = []
    try:
        with connect() as conn:
            return write_record(conn, payload, record_id, form, created)
    except Exception:
        for path in created:
            path.unlink(missing_ok=True)
        raise


def post_data(path, payload):
    with connect() as conn:
        if path == "/api/care":
            care.action(conn, payload, date.today())
        elif path == "/api/household":
            name = (payload.get("name") or "").strip()
            label = (payload.get("label") or "").strip()
            if not name or not label:
                raise ValueError("Owner name and household label are required")
            conn.execute("UPDATE household SET name = ?, label = ? WHERE id = 1", (name, label))
        elif path == "/api/pets":
            pet_id = slug(payload.get("name", "pet"))
            exists = conn.execute("SELECT 1 FROM pets WHERE id = ?", (pet_id,)).fetchone()
            if exists:
                pet_id = f"{pet_id}-{uuid.uuid4().hex[:4]}"
            conn.execute(
                "INSERT INTO pets (id, name, species, breed, sex, altered, dob, photo, accent, microchip, license, weight_unit, weight_min, weight_max, bio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (pet_id, payload.get("name"), payload.get("species", "Dog"), payload.get("breed"), payload.get("sex"), payload.get("altered"), payload.get("dob"), "illustration.png", "#EC6A4D", payload.get("microchip"), "", unit(payload.get("weightUnit", "kg")), None, None, ""),
            )
            if "vetId" in payload:
                assign_vet(conn, pet_id, payload["vetId"])
            if payload.get("weight"):
                conn.execute("INSERT INTO weight_entries (pet_id, entry_date, label, value) VALUES (?, ?, ?, ?)", (pet_id, date.today().isoformat(), datetime.now().strftime("%b"), weight_value(conn, pet_id, payload["weight"], payload.get("weightUnit"))))
            conn.execute("INSERT OR REPLACE INTO food (pet_id, brand, product, type, amount, schedule, calories, treats, notes) VALUES (?, '', '', '', '', '', '', '', '')", (pet_id,))
        elif path == "/api/records":
            write_record(conn, payload)
        elif path == "/api/weights":
            conn.execute("INSERT INTO weight_entries (pet_id, entry_date, label, value, note) VALUES (?, ?, ?, ?, ?)", (payload["petId"], payload.get("date") or date.today().isoformat(), datetime.fromisoformat(payload.get("date") or date.today().isoformat()).strftime("%b"), weight_value(conn, payload["petId"], payload["weight"], payload.get("weightUnit")), payload.get("note")))
        elif path == "/api/documents":
            conn.execute("INSERT INTO documents (pet_id, name, kind, date, size, tag) VALUES (?, ?, ?, ?, ?, ?)", (payload["petId"], payload.get("name"), payload.get("kind", "PDF"), payload.get("date") or date.today().isoformat(), payload.get("size", "Local file"), payload.get("tag")))
        elif path == "/api/visits":
            conn.execute("INSERT INTO visits (date, time, title, pet_id, with_name, place, kind, upcoming, total_cost) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)", (payload.get("date"), payload.get("time"), payload.get("title"), payload["petId"], payload.get("with"), payload.get("place"), payload.get("kind"), payload.get("totalCost", "")))
        elif path == "/api/vets":
            vet_id = slug(payload.get("name", "vet"))
            if conn.execute("SELECT 1 FROM vets WHERE id = ?", (vet_id,)).fetchone():
                vet_id = f"{vet_id}-{uuid.uuid4().hex[:4]}"
            conn.execute("INSERT INTO vets VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)", (vet_id, payload.get("name"), payload.get("contact"), payload.get("role"), payload.get("phone"), payload.get("email"), payload.get("address"), payload.get("hours", ""), int(payload.get("role") == "Emergency")))
            assign_pets(conn, vet_id, payload)
        elif path == "/api/food":
            conn.execute("UPDATE food SET brand = ?, product = ?, type = ?, amount = ?, schedule = ?, notes = ? WHERE pet_id = ?", (payload.get("brand"), payload.get("product"), payload.get("type"), payload.get("amount"), payload.get("schedule"), payload.get("notes"), payload["petId"]))
        elif path == "/api/vaccines":
            conn.execute("INSERT INTO vaccines (pet_id, name, type, given, due, status, by_name) VALUES (?, ?, ?, ?, ?, ?, ?)", (payload["petId"], payload.get("name"), payload.get("type"), payload.get("given"), payload.get("due"), payload.get("status", "current"), payload.get("by")))
        elif path == "/api/medications":
            conn.execute("INSERT INTO medications (pet_id, name, purpose, dose, freq, next, color, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (payload["petId"], payload.get("name"), payload.get("purpose"), payload.get("dose"), payload.get("freq"), payload.get("next"), payload.get("color", "#EC6A4D"), payload.get("cost", "")))
            conn.execute("UPDATE medications SET refill=?, date_alerts=? WHERE id=last_insert_rowid()",
                         (payload.get("refill"), int(payload.get("dateAlerts") is not False)))
        elif path == "/api/reminders":
            reminder_id = f"{slug(payload.get('title', 'reminder'))}-{uuid.uuid4().hex[:4]}"
            due = payload.get("due") or date.today().isoformat()
            days = (date.fromisoformat(due) - date.today()).days
            conn.execute("INSERT INTO reminders (id, pet_id, kind, title, detail, due, status, days) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (reminder_id, payload.get("petId"), payload.get("kind"), payload.get("title"), payload.get("detail"), due, payload.get("status", "soon"), days))
            conn.execute("UPDATE reminders SET repeat=? WHERE id=?", (care.repeat_value(payload), reminder_id))
        else:
            return False
    return True


def save_pet_photo(file_item):
    if file_item is None or not getattr(file_item, "filename", ""):
        return None
    original_name = Path(file_item.filename).name
    mime_type = file_item.type or mimetypes.guess_type(original_name)[0] or "application/octet-stream"
    if mime_type not in {"image/png","image/jpeg","image/gif","image/webp"}:
        raise ValueError("Pet photo must be an image")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    suffix = Path(original_name).suffix.lower()
    if suffix not in (".jpg", ".jpeg", ".png", ".gif", ".webp"):
        suffix = mimetypes.guess_extension(mime_type) or ".jpg"
    stored_name = f"{uuid.uuid4().hex}-{slug(Path(original_name).stem)}{suffix}"
    destination = UPLOAD_DIR / stored_name
    total = 0
    with destination.open("wb") as out:
        while True:
            chunk = file_item.file.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_UPLOAD_BYTES:
                out.close()
                destination.unlink(missing_ok=True)
                raise ValueError("Photo is larger than 20 MB")
            out.write(chunk)
    return f"uploads/{stored_name}"


def save_pet_form(form, pet_id=None):
    name = form.getfirst("name")
    if not name:
        raise ValueError("Pet name is required")
    file_item = form["photoFile"] if "photoFile" in form and getattr(form["photoFile"], "filename", "") else None
    new_photo = save_pet_photo(file_item)
    old = None
    try:
        with connect() as conn:
            if pet_id:
                old = conn.execute("SELECT photo FROM pets WHERE id = ?", (pet_id,)).fetchone()
                if not old:
                    raise ValueError("Pet not found")
                conn.execute(
                    """
                    UPDATE pets
                    SET name = ?, species = ?, breed = ?, sex = ?, altered = ?, dob = ?, microchip = ?,
                        photo = COALESCE(?, photo)
                    WHERE id = ?
                    """,
                    (name, form.getfirst("species", "Dog"), form.getfirst("breed"), form.getfirst("sex"), form.getfirst("altered"), form.getfirst("dob"), form.getfirst("microchip"), new_photo, pet_id),
                )
            else:
                pet_id = slug(name)
                if conn.execute("SELECT 1 FROM pets WHERE id = ?", (pet_id,)).fetchone():
                    pet_id = f"{pet_id}-{uuid.uuid4().hex[:4]}"
                conn.execute(
                    "INSERT INTO pets (id, name, species, breed, sex, altered, dob, photo, accent, microchip, license, weight_unit, weight_min, weight_max, bio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (pet_id, name, form.getfirst("species", "Dog"), form.getfirst("breed"), form.getfirst("sex"), form.getfirst("altered"), form.getfirst("dob"), new_photo or "illustration.png", "#EC6A4D", form.getfirst("microchip"), "", unit(form.getfirst("weightUnit", "kg")), None, None, ""),
                )
                conn.execute("INSERT OR REPLACE INTO food (pet_id, brand, product, type, amount, schedule, calories, treats, notes) VALUES (?, '', '', '', '', '', '', '', '')", (pet_id,))
            if "previousUnit" in form:
                change_profile_unit(conn, pet_id, form.getfirst("weightUnit"), form.getfirst("previousUnit"))
            if "vetId" in form:
                assign_vet(conn, pet_id, form.getfirst("vetId"))
            if form.getfirst("weight"):
                conn.execute("INSERT INTO weight_entries (pet_id, entry_date, label, value) VALUES (?, ?, ?, ?)", (pet_id, date.today().isoformat(), datetime.now().strftime("%b"), weight_value(conn, pet_id, form.getfirst("weight"), form.getfirst("weightUnit"))))
    except Exception:
        unlink_document_file(new_photo)
        raise
    if new_photo and old:
        unlink_document_file(old["photo"])
    return pet_id


def put_data(path, payload):
    if path == "/api/household":
        name = (payload.get("name") or "").strip()
        label = (payload.get("label") or "").strip()
        if not name or not label:
            raise ValueError("Owner name and household label are required")
        with connect() as conn:
            conn.execute("UPDATE household SET name = ?, label = ? WHERE id = 1", (name, label))
        return True
    parts = path.strip("/").split("/")
    if len(parts) != 3 or parts[0] != "api":
        return False
    resource, item_id = parts[1], parts[2]
    with connect() as conn:
        if resource == "pets":
            conn.execute(
                """
                UPDATE pets
                SET name = ?, species = ?, breed = ?, sex = ?, altered = ?, dob = ?, microchip = ?
                WHERE id = ?
                """,
                (payload.get("name"), payload.get("species", "Dog"), payload.get("breed"), payload.get("sex"), payload.get("altered"), payload.get("dob"), payload.get("microchip"), item_id),
            )
            if payload.get("weight"):
                conn.execute("INSERT INTO weight_entries (pet_id, entry_date, label, value) VALUES (?, ?, ?, ?)", (item_id, date.today().isoformat(), datetime.now().strftime("%b"), weight_value(conn, item_id, payload["weight"], payload.get("weightUnit"))))
            if "vetId" in payload:
                assign_vet(conn, item_id, payload["vetId"])
        elif resource == "records":
            write_record(conn, payload, item_id)
        elif resource == "documents":
            if conn.execute("SELECT 1 FROM record_documents l JOIN records r ON r.id=l.record_id WHERE l.document_id=? AND r.pet_id<>?", (item_id,payload["petId"])).fetchone():
                raise ValueError("Unlink this document from its medical records before changing pets.")
            conn.execute(
                "UPDATE documents SET reviewed_at = CASE WHEN pet_id = ? THEN reviewed_at END, reviewed_entries = CASE WHEN pet_id = ? THEN reviewed_entries ELSE '[]' END, pet_id = ?, name = ?, kind = ?, date = ?, tag = ? WHERE id = ?",
                (payload["petId"], payload["petId"], payload["petId"], payload.get("name"), payload.get("kind", "PDF"), payload.get("date") or date.today().isoformat(), payload.get("tag"), item_id),
            )
        elif resource == "visits":
            conn.execute(
                "UPDATE visits SET date = ?, time = ?, title = ?, pet_id = ?, with_name = ?, place = ?, kind = ?, upcoming = ?, total_cost = ? WHERE id = ?",
                (payload.get("date"), payload.get("time"), payload.get("title"), payload["petId"], payload.get("with"), payload.get("place"), payload.get("kind"), int(payload.get("upcoming", 1)), payload.get("totalCost", ""), item_id),
            )
        elif resource == "vets":
            conn.execute(
                "UPDATE vets SET name = ?, contact = ?, role = ?, phone = ?, email = ?, address = ?, hours = ?, emergency_flag = ? WHERE id = ?",
                (payload.get("name"), payload.get("contact"), payload.get("role"), payload.get("phone"), payload.get("email"), payload.get("address"), payload.get("hours", ""), int(payload.get("role") == "Emergency"), item_id),
            )
            assign_pets(conn, item_id, payload)
        elif resource == "weights":
            entry_date = payload.get("date") or date.today().isoformat()
            conn.execute(
                "UPDATE weight_entries SET pet_id = ?, entry_date = ?, label = ?, value = ?, note = ? WHERE id = ?",
                (payload["petId"], entry_date, datetime.fromisoformat(entry_date).strftime("%b"), weight_value(conn, payload["petId"], payload["weight"], payload.get("weightUnit")), payload.get("note"), item_id),
            )
        elif resource == "vaccines":
            conn.execute(
                "UPDATE vaccines SET pet_id = ?, name = ?, type = ?, given = ?, due = ?, status = ?, by_name = ? WHERE id = ?",
                (payload["petId"], payload.get("name"), payload.get("type"), payload.get("given"), payload.get("due"), payload.get("status", "current"), payload.get("by"), item_id),
            )
        elif resource == "medications":
            conn.execute(
                "UPDATE medications SET pet_id = ?, name = ?, purpose = ?, dose = ?, freq = ?, next = ?, color = ?, cost = ? WHERE id = ?",
                (payload["petId"], payload.get("name"), payload.get("purpose"), payload.get("dose"), payload.get("freq"), payload.get("next"), payload.get("color", "#EC6A4D"), payload.get("cost", ""), item_id),
            )
            conn.execute("UPDATE medications SET refill=? WHERE id=?", (payload.get("refill"),item_id))
        elif resource == "reminders":
            due = payload.get("due") or date.today().isoformat()
            interval = care.repeat_value(payload)
            conn.execute("""UPDATE reminders SET repeat=?,
                         anchor_day=CASE WHEN due=? AND repeat=? THEN anchor_day END,
                         snooze=CASE WHEN due=? THEN snooze END WHERE id=?""",
                         (interval,due,interval,due,item_id))
            days = (date.fromisoformat(due) - date.today()).days
            conn.execute(
                "UPDATE reminders SET pet_id = ?, kind = ?, title = ?, detail = ?, due = ?, status = ?, days = ? WHERE id = ?",
                (payload.get("petId"), payload.get("kind"), payload.get("title"), payload.get("detail"), due, payload.get("status", "soon"), days, item_id),
            )
        else:
            return False
    return True


def unlink_document_file(file_path):
    if not file_path:
        return
    source = (DATA_DIR / file_path).resolve()
    upload_root = UPLOAD_DIR.resolve()
    if upload_root in source.parents and source.exists():
        source.unlink(missing_ok=True)


def serve_upload_file(handler, filename, head_only=False):
    safe_name = Path(filename).name
    source = (UPLOAD_DIR / safe_name).resolve()
    upload_root = UPLOAD_DIR.resolve()
    if upload_root not in source.parents or not source.exists():
        handler.send_error(HTTPStatus.NOT_FOUND)
        return
    mime_type = mimetypes.guess_type(str(source))[0] or "application/octet-stream"
    if mime_type not in {"image/png","image/jpeg","image/gif","image/webp"}:
        handler.send_error(404)
        return
    handler.send_response(HTTPStatus.OK)
    handler.send_header("Content-Type", mime_type)
    handler.send_header("Content-Length", str(source.stat().st_size))
    handler.end_headers()
    if head_only:
        return
    with source.open("rb") as stream:
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            handler.wfile.write(chunk)


def delete_data(path):
    parts = path.strip("/").split("/")
    if len(parts) != 3 or parts[0] != "api":
        return False
    resource, item_id = parts[1], parts[2]
    with connect() as conn:
        if resource == "documents":
            row = conn.execute("SELECT file_path FROM documents WHERE id = ?", (item_id,)).fetchone()
            conn.execute("DELETE FROM documents WHERE id = ?", (item_id,))
            if row:
                unlink_document_file(row["file_path"])
        elif resource == "records":
            conn.execute("DELETE FROM records WHERE id = ?", (item_id,))
        elif resource == "visits":
            conn.execute("DELETE FROM visits WHERE id = ?", (item_id,))
        elif resource == "vets":
            conn.execute("UPDATE pets SET vet_id = NULL WHERE vet_id = ?", (item_id,))
            conn.execute("DELETE FROM vets WHERE id = ?", (item_id,))
        elif resource == "pets":
            if conn.execute("SELECT COUNT(*) FROM pets").fetchone()[0] <= 1:
                raise ValueError("Keep at least one pet profile")
            pet_row = conn.execute("SELECT photo FROM pets WHERE id = ?", (item_id,)).fetchone()
            file_rows = conn.execute("SELECT file_path FROM documents WHERE pet_id = ? AND file_path IS NOT NULL", (item_id,)).fetchall()
            conn.execute("DELETE FROM pets WHERE id = ?", (item_id,))
            if pet_row:
                unlink_document_file(pet_row["photo"])
            for row in file_rows:
                unlink_document_file(row["file_path"])
        elif resource == "weights":
            conn.execute("DELETE FROM weight_entries WHERE id = ?", (item_id,))
        elif resource == "vaccines":
            conn.execute("DELETE FROM vaccines WHERE id = ?", (item_id,))
        elif resource == "medications":
            conn.execute("DELETE FROM medications WHERE id = ?", (item_id,))
        elif resource == "reminders":
            conn.execute("DELETE FROM reminders WHERE id = ?", (item_id,))
        else:
            return False
    return True


def save_document_upload(form, connection=None, created=None):
    file_item = form["file"] if "file" in form and getattr(form["file"], "filename", "") else None
    pet_id = form.getfirst("petId")
    name = form.getfirst("name")
    if not pet_id:
        raise ValueError("Pet is required")
    if not name and file_item is not None:
        name = Path(file_item.filename).stem
    if not name:
        raise ValueError("Document name is required")

    file_path = None
    mime_type = None
    original_name = None
    size = "Local file"
    kind = form.getfirst("kind") or "PDF"

    if file_item is not None:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        original_name = Path(file_item.filename).name
        mime_type = file_item.type or mimetypes.guess_type(original_name)[0] or "application/octet-stream"
        kind = document_kind(original_name, mime_type)
        safe_name = slug(Path(original_name).stem)
        suffix = Path(original_name).suffix.lower()
        stored_name = f"{uuid.uuid4().hex}-{safe_name}{suffix}"
        destination = UPLOAD_DIR / stored_name
        total = 0
        if created is not None:
            created.append(destination)
        with destination.open("wb") as out:
            while True:
                chunk = file_item.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_UPLOAD_BYTES:
                    out.close()
                    destination.unlink(missing_ok=True)
                    raise ValueError("File is larger than 20 MB")
                out.write(chunk)
        file_path = f"uploads/{stored_name}"
        size = format_size(total)

    with (nullcontext(connection) if connection is not None else connect()) as conn:
        cursor = conn.execute(
            """
            INSERT INTO documents (pet_id, name, kind, date, size, tag, file_path, mime_type, original_name)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (pet_id, name, kind, form.getfirst("date") or date.today().isoformat(), size, form.getfirst("tag"), file_path, mime_type, original_name),
        )
        return cursor.lastrowid


def verified_review_entry(db, item, pet, document):
    """A receipt summary can only point to an existing record in this household."""
    if (not isinstance(item, dict) or set(item) != {"kind", "id", "label"} or
        not all(isinstance(item[key], str) for key in item) or not 1 <= len(item["id"]) <= 128):
        raise ValueError("Invalid saved entry reference.")
    kind, item_id = item["kind"], item["id"]
    queries = {
        "vet": ("SELECT name FROM vets WHERE id=?", (item_id,)),
        "weight": ("SELECT CAST(value AS TEXT) || ' ' || pets.weight_unit FROM weight_entries JOIN pets ON pets.id=weight_entries.pet_id WHERE weight_entries.id=? AND pet_id=?", (item_id, pet)),
        "medication": ("SELECT name FROM medications WHERE id=? AND pet_id=?", (item_id, pet)),
        "appointment": ("SELECT title FROM visits WHERE id=? AND pet_id=?", (item_id, pet)),
        "reminder": ("SELECT title FROM reminders WHERE id=? AND pet_id=?", (item_id, pet)),
    }
    type_for = {"historicalVisit": "Wellness", "test": "Lab", "medicationHistory": "Medication"}
    if kind in type_for:
        statement = ("SELECT records.title FROM records JOIN record_documents l ON l.record_id=records.id "
                     "WHERE records.id=? AND records.pet_id=? AND records.type=? AND l.document_id=?")
        parameters = (item_id, pet, type_for[kind], document)
    elif kind in queries:
        statement, parameters = queries[kind]
    else:
        raise ValueError("Unknown saved entry type.")
    match = db.execute(statement, parameters).fetchone()
    if not match or not match[0]:
        raise ValueError("A saved entry could not be verified.")
    return {"kind": kind, "id": item_id, "label": str(match[0])[:180]}


class Handler(SimpleHTTPRequestHandler):
    def log_error(self, *args):
        pass

    def log_request(self, code="-", size="-"):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-src blob:; object-src 'none'; base-uri 'none'")
        super().end_headers()

    def translate_path(self, path):
        parsed = urlparse(path)
        clean = unquote(parsed.path).lstrip("/")
        if clean not in {"index.html", "illustration.png", "styles.css", "bundle.js", "vet-pdf.js", "NOTICE.txt"}:
            return str(ROOT / "missing-static-file")
        return str(ROOT / clean)

    def send_json(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def auth_enabled(self):
        return bool(AUTH_USER and AUTH_PASSWORD)

    def authorized(self):
        if not self.auth_enabled():
            return False
        header = self.headers.get("Authorization", "")
        if not header.startswith("Basic "):
            return False
        try:
            decoded = base64.b64decode(header.split(" ", 1)[1], validate=True).decode("utf-8")
        except Exception:
            return False
        user, sep, password = decoded.partition(":")
        return sep == ":" and hmac.compare_digest(user.encode(), AUTH_USER.encode()) and hmac.compare_digest(password.encode(), AUTH_PASSWORD.encode())

    def require_auth(self):
        if not self.auth_enabled():
            self.send_error(403)
            return False
        if self.command not in ("GET","HEAD"):
            if self.headers.get("Sec-Fetch-Site") in ("cross-site","same-site"):
                self.send_error(403)
                return False
            origin = self.headers.get("Origin")
            if origin and urlparse(origin).netloc != self.headers.get("Host"):
                self.send_error(403)
                return False
            size = self.headers.get("Content-Length","0")
            if len(size)>9 or not size.isdecimal() or int(size)>MAX_UPLOAD_BYTES+65536:
                self.send_error(413)
                return False
        if self.authorized():
            return True
        body = b"Authentication required"
        self.send_response(HTTPStatus.UNAUTHORIZED)
        self.send_header("WWW-Authenticate", f'Basic realm="{AUTH_REALM}", charset="UTF-8"')
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return False

    def send_download(self, filename, content_type, body, head_only=False):
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def send_document_file(self, doc_id, download=False, head_only=False, pet=None):
        with connect() as conn:
            row = conn.execute("SELECT pet_id, name, file_path, mime_type, original_name FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not row or not row["file_path"] or (pet is not None and row["pet_id"] != pet):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        source = (DATA_DIR / row["file_path"]).resolve()
        upload_root = UPLOAD_DIR.resolve()
        if upload_root not in source.parents or not source.exists():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        mime_type = row["mime_type"] or mimetypes.guess_type(str(source))[0] or "application/octet-stream"
        filename = row["original_name"] or f"{slug(row['name'])}{source.suffix}"
        filename = re.sub(r'[^A-Za-z0-9_. -]', '_', filename)
        if mime_type not in {"image/png","image/jpeg","image/gif","image/webp","application/pdf"}:
            mime_type="application/octet-stream"
            download=True
        disposition = "attachment" if download else "inline"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(source.stat().st_size))
        self.send_header("Content-Disposition", f'{disposition}; filename="{filename}"')
        self.end_headers()
        if head_only:
            return
        with source.open("rb") as stream:
            while True:
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def do_GET(self):
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if parsed.path == "/api/ai":
            with connect() as db:
                self.send_json(200, ai.settings(db))
            return
        if parsed.path == "/api/integrations/status":
            self.send_json(200, {} if DEMO else sync.status())
            return
        if parsed.path == "/api/integrations":
            self.send_json(HTTPStatus.OK, {k: "off" if DEMO else sync.mode(k) for k in sync.SERVICES})
            return
        if parsed.path == "/api/data":
            self.send_json(HTTPStatus.OK, get_data())
            return
        if parsed.path == "/api/first-setup":
            with connect() as db:
                row = db.execute("SELECT pet_id AS pet, step, status FROM first_setup WHERE id=1").fetchone()
            self.send_json(200, dict(row) if row and not DEMO else {})
            return
        if parsed.path == "/api/export/json":
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            self.send_download(f"pet-tracker-export-{stamp}.json", "application/json", json.dumps(get_data(), indent=2).encode())
            return
        if parsed.path == "/api/export/sqlite":
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            self.send_download(f"pet-tracker-backup-{stamp}.sqlite3", "application/vnd.sqlite3", DB_PATH.read_bytes())
            return
        parts = parsed.path.strip("/").split("/")
        if len(parts) == 3 and parts[:2] == ["api", "uploads"]:
            serve_upload_file(self, parts[2])
            return
        if len(parts) == 4 and parts[:2] == ["api", "documents"] and parts[3] == "file":
            try:
                self.send_document_file(int(parts[2]), download="download=1" in parsed.query,
                                        pet=parse_qs(parsed.query, keep_blank_values=True).get("pet", [None])[0])
            except ValueError:
                self.send_error(HTTPStatus.NOT_FOUND)
            return
        if parsed.path == "/":
            self.path = "/index.html"
        return super().do_GET()

    def do_HEAD(self):
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if parsed.path == "/api/export/json":
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            self.send_download(f"pet-tracker-export-{stamp}.json", "application/json", json.dumps(get_data(), indent=2).encode(), head_only=True)
            return
        if parsed.path == "/api/export/sqlite":
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            self.send_download(f"pet-tracker-backup-{stamp}.sqlite3", "application/vnd.sqlite3", DB_PATH.read_bytes(), head_only=True)
            return
        parts = parsed.path.strip("/").split("/")
        if len(parts) == 3 and parts[:2] == ["api", "uploads"]:
            serve_upload_file(self, parts[2], head_only=True)
            return
        if len(parts) == 4 and parts[:2] == ["api", "documents"] and parts[3] == "file":
            try:
                self.send_document_file(int(parts[2]), download="download=1" in parsed.query, head_only=True,
                                        pet=parse_qs(parsed.query, keep_blank_values=True).get("pet", [None])[0])
            except ValueError:
                self.send_error(HTTPStatus.NOT_FOUND)
            return
        return super().do_HEAD()

    def handle_ai(self, assistant):
        if not self.auth_enabled():
            return self.send_json(403, {"error":"Household sign-in required."})
        try:
            length = int(self.headers.get("Content-Length","0"))
            if not 0 < length <= 8192 or self.headers.get_content_type() != "application/json":
                return self.send_json(400, {"error":"Expected a small JSON request."})
            body = json.loads(self.rfile.read(length))
            if not isinstance(body,dict):
                raise ValueError("Expected a JSON object.")
            with connect() as db:
                if assistant:
                    scheme, _, token = self.headers.get("Authorization","").partition(" ")
                    if scheme.lower() != "bearer":
                        raise PermissionError
                    result = ai.invoke(db,token,body,weight_value)
                else:
                    result = ai.manage(db,body,weight_value)
        except PermissionError:
            return self.send_json(403, {"error":"Check assistant key and permissions in Integrations."})
        except (TypeError, OverflowError, RecursionError, UnicodeError, json.JSONDecodeError):
            return self.send_json(400, {"error":"Invalid request."})
        except ValueError as e:
            return self.send_json(400, {"error":str(e)})
        except sqlite3.Error:
            return self.send_json(503, {"error":"Records unavailable. Refresh before retrying."})
        self.send_json(200, result)

    def do_POST(self):
        if urlparse(self.path).path == "/api/ai/tool":
            return self.handle_ai(True)
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        length = int(self.headers.get("Content-Length", "0"))
        if parsed.path == "/api/ai":
            return self.handle_ai(False)
        if parsed.path == "/api/documents/recognize":
            if not 0 < length <= 1024 or self.headers.get_content_type() != "application/json":
                return self.send_json(400, {"error": "Expected a document reference."})
            try:
                request = json.loads(self.rfile.read(length))
                if (not isinstance(request, dict) or set(request) != {"documentId", "petId"}
                    or type(request["documentId"]) is not int or not isinstance(request["petId"], str)
                    or not 0 < request["documentId"] < 2**63):
                    raise ValueError
                with connect() as db:
                    row = db.execute("SELECT file_path FROM documents WHERE id=? AND pet_id=?",
                                     (request["documentId"], request["petId"])).fetchone()
                source = (DATA_DIR / row["file_path"]).resolve() if row and row["file_path"] else None
                if source is None or source.parent != UPLOAD_DIR.resolve() or not source.is_file():
                    return self.send_json(404, {"error": "Document not found for this pet."})
                if source.stat().st_size > MAX_UPLOAD_BYTES:
                    return self.send_json(200, {"ok": True, "data": {"status": "unsupported", "pages": []}})
                return self.send_json(200, {"ok": True, "data": document_ocr.recognize(source)})
            except (ValueError, TypeError, UnicodeError):
                return self.send_json(400, {"error": "Invalid document reference."})
            except (sqlite3.Error, OSError):
                return self.send_json(503, {"status": "unavailable", "pages": []})

        if parsed.path == "/api/check-update":
            if DEMO or length or self.headers.get_content_type() != "application/json":
                self.send_json(400, {"error": True})
                return
            try:
                releases = sync.send(RELEASES_URL, None, method="GET")
                result = update_status(releases)
            except (OSError, ValueError, TypeError, AttributeError):
                self.send_json(502, {"error": True})
                return
            self.send_json(200, result)
            return
        if parsed.path in ("/api/integrations/test","/api/integrations/retry"):
            if self.headers.get_content_type() != "application/json" or length > 256:
                self.send_json(400, {"ok":False,"message":"Invalid test request."})
                return
            try:
                payload = json.loads(self.rfile.read(length))
            except ValueError:
                payload = None
            if DEMO or payload not in [{"service":k} for k in sync.SERVICES]:
                self.send_json(400, {"ok":False,"message":"Test unavailable."})
                return
            if parsed.path.endswith("/retry"):
                service=payload["service"]
                if sync.mode(service)!="sync":
                    self.send_json(400, {"ok":False,"message":"Sync is off."})
                elif not sync.run_sync(get_data,DATA_DIR,service):
                    self.send_json(409, {"ok":False,"message":"Sync already in progress."})
                else:
                    self.send_json(200, {"ok":True,"status":sync.status()})
                return
            ok, message = sync.connection_test(payload["service"])
            self.send_json(200 if ok else 400, {"ok":ok,"message":message})
            return
        try:
            upload_id = None
            content_type = self.headers.get("Content-Type", "")
            if parsed.path == "/api/records" and content_type.startswith("multipart/form-data"):
                upload_id = save_record_form(parse_multipart(self.headers, self.rfile.read(length)))
            elif parsed.path == "/api/documents" and content_type.startswith("multipart/form-data"):
                form = parse_multipart(self.headers, self.rfile.read(length))
                upload_id = save_document_upload(form)
            elif parsed.path == "/api/pets" and content_type.startswith("multipart/form-data"):
                form = parse_multipart(self.headers, self.rfile.read(length))
                save_pet_form(form)
            else:
                payload = json.loads(self.rfile.read(length) or b"{}")
                if not post_data(parsed.path, payload):
                    self.send_error(HTTPStatus.NOT_FOUND)
                    return
            self.send_json(HTTPStatus.OK, {"ok": True, "data": get_data(), **({"documentId": upload_id} if upload_id else {})})
        except Exception as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})

    def do_PUT(self):
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        length = int(self.headers.get("Content-Length", "0"))
        review = re.fullmatch(r"/api/documents/([1-9]\d{0,17})/review", parsed.path)
        if review:
            if DEMO or not 0 < length <= 8192 or self.headers.get_content_type() != "application/json":
                return self.send_json(400, {"error": "Expected a document review reference."})
            try:
                value = json.loads(self.rfile.read(length))
                if not isinstance(value, dict) or set(value) - {"petId","entries"} or not isinstance(value.get("petId"), str):
                    raise ValueError
                entries=value.get("entries", [])
                if not isinstance(entries, list) or len(entries)>20:
                    raise ValueError
                pet, document=value["petId"], int(review[1])
                with connect() as db:
                    db.execute("BEGIN IMMEDIATE")
                    source=db.execute("SELECT reviewed_entries FROM documents WHERE id=? AND pet_id=? AND file_path IS NOT NULL",(document,pet)).fetchone()
                    if not source:
                        return self.send_json(404, {"error": "Document not found for this pet."})
                    found=[verified_review_entry(db,item,pet,document) for item in entries]
                    receipt={(x["kind"],x["id"]):x for x in json.loads(source["reviewed_entries"])}
                    receipt.update({(x["kind"],x["id"]):x for x in found})
                    db.execute("UPDATE documents SET reviewed_at=COALESCE(reviewed_at,?), reviewed_entries=? WHERE id=?",
                               (datetime.now(timezone.utc).isoformat(timespec="seconds"),json.dumps(list(receipt.values())[-60:]),document))
                return self.send_json(200, {"ok": True, "data": get_data()})
            except (ValueError, UnicodeError):
                return self.send_json(400, {"error": "Invalid document review reference."})
            except sqlite3.Error:
                return self.send_json(503, {"error": "Could not save document review status."})
        if parsed.path == "/api/first-setup":
            if DEMO or not 1 <= length <= 1024 or self.headers.get_content_type() != "application/json":
                return self.send_json(400, {"error": "Invalid setup state."})
            try:
                value = json.loads(self.rfile.read(length))
                if not isinstance(value, dict) or set(value) != {"pet","step","status"}:
                    raise ValueError
                pet, step, status = (value[k] for k in ("pet","step","status"))
                if (not isinstance(pet, str) or len(pet)>120 or type(step) is not int
                    or not 0 <= step <= 4 or status not in ("active","paused","done")
                    or (step > 0 and not pet)):
                    raise ValueError
                with connect() as db:
                    if pet and not db.execute("SELECT 1 FROM pets WHERE id=?", (pet,)).fetchone():
                        raise ValueError
                    db.execute("INSERT INTO first_setup VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET pet_id=excluded.pet_id, step=excluded.step, status=excluded.status",
                               (pet, step, status))
            except (ValueError, TypeError, UnicodeError):
                return self.send_json(400, {"error": "Invalid setup state."})
            except sqlite3.Error:
                return self.send_json(503, {"error": "Could not save setup progress."})
            return self.send_json(200, {"ok": True, "data": {"pet":pet, "step":step, "status":status}})
        try:
            upload_id = None
            content_type = self.headers.get("Content-Type", "")
            parts = parsed.path.strip("/").split("/")
            if len(parts) == 3 and parts[:2] == ["api", "records"] and content_type.startswith("multipart/form-data"):
                upload_id = save_record_form(parse_multipart(self.headers, self.rfile.read(length)), int(parts[2]))
            elif len(parts) == 3 and parts[:2] == ["api", "pets"] and content_type.startswith("multipart/form-data"):
                form = parse_multipart(self.headers, self.rfile.read(length))
                save_pet_form(form, parts[2])
            else:
                payload = json.loads(self.rfile.read(length) or b"{}")
                if not put_data(parsed.path, payload):
                    self.send_error(HTTPStatus.NOT_FOUND)
                    return
            self.send_json(HTTPStatus.OK, {"ok": True, "data": get_data(), **({"documentId": upload_id} if upload_id else {})})
        except Exception as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})

    def do_DELETE(self):
        if not self.require_auth():
            return
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        try:
            if not delete_data(parsed.path):
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            self.send_json(HTTPStatus.OK, {"ok": True, "data": get_data()})
        except Exception as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})


if __name__ == "__main__":
    if bool(AUTH_USER) != bool(AUTH_PASSWORD):
        raise SystemExit("Configure both sign-in fields or neither")
    import backup, threading
    DATA_DIR = DATA_DIR.resolve()
    DATA_DIR.mkdir(mode=0o700,parents=True,exist_ok=True)
    if not AUTH_PASSWORD:
        AUTH_USER = "owner"
        key = DATA_DIR / "login-password"
        if not key.exists():
            with key.open("x") as f:
                key.chmod(0o600)
                f.write(secrets.token_urlsafe(24)+"\n")
        AUTH_PASSWORD = key.read_text().strip()
        if not AUTH_PASSWORD:
            raise SystemExit("Missing local sign-in password")
    if DB_PATH.exists():
        backup.snapshot(DATA_DIR)
    init_db()
    threading.Thread(target=sync.worker, args=(get_data, DATA_DIR), daemon=True).start()
    port = int(os.environ.get("PORT", "8080"))
    print(f"Pawprint listening on port {port}")
    ThreadingHTTPServer((os.getenv("BIND","127.0.0.1"), port), Handler).serve_forever()
