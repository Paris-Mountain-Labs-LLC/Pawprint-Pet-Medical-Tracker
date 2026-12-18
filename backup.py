"""Consistent SQLite snapshot plus referenced uploads. Restore only into an empty directory."""
from contextlib import closing
import os
import sqlite3
import tempfile
import zipfile
from datetime import date
from pathlib import Path

DB = "pet_tracker.sqlite3"


def check(db):
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Database integrity check failed")
    return {r[0] for r in db.execute("SELECT file_path FROM documents UNION SELECT photo FROM pets")
            if r[0] and r[0].startswith("uploads/")}


def snapshot(root, force=False):
    out = root / "backups"
    out.mkdir(mode=0o700, exist_ok=True)
    dest = out / f"care-{date.today()}.zip"
    if dest.exists() and not force:
        stamp = dest.stat().st_mtime_ns
        if all(f.stat().st_mtime_ns <= stamp for f in (root/DB,root/(DB+"-wal"),root/"uploads") if f.exists()):
            return dest
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        path = Path(tmp)
        with closing(sqlite3.connect((root/DB).as_uri()+"?mode=ro",uri=True)) as src, closing(sqlite3.connect(path/DB)) as db:
            src.backup(db)
            files = check(db)
        with zipfile.ZipFile(path/"backup", "w", zipfile.ZIP_DEFLATED) as archive:
            archive.write(path/DB,DB)
            for name in files:
                source = root/name
                if (source.is_symlink() or (root/"uploads").is_symlink() or
                        name != "uploads/"+source.name or not source.is_file()):
                    raise ValueError("Invalid upload")
                archive.write(source,name)
        with zipfile.ZipFile(path/"backup") as saved:
            if saved.testzip() is not None:
                raise ValueError("Backup verification failed")
        (path/"backup").chmod(0o600)
        (path/"backup").replace(dest)
    for old in sorted(out.glob("care-????-??-??.zip"))[:-14]:
        old.unlink()
    return dest


def restore(archive, root):
    root.mkdir(exist_ok=True, parents=True)
    if any(root.iterdir()):
        raise ValueError("Restore requires an empty directory")
    with zipfile.ZipFile(archive) as z, tempfile.TemporaryDirectory(dir=root) as tmp:
        path = Path(tmp)
        z.extract(DB,path)
        with closing(sqlite3.connect(path/DB)) as db:
            # A backup may predate revocation. Never reactivate old assistant keys.
            if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_clients'").fetchone():
                with db:
                    db.execute("UPDATE ai_clients SET digest=NULL, mode='off', chip=0")
                    db.execute("UPDATE ai_changes SET request=NULL,state='cancelled' WHERE state='pending'")
            for name in check(db):
                if name != 'uploads/'+Path(name).name:
                    raise ValueError("Invalid upload path")
                z.extract(name,path)
        if (path/'uploads').exists():
            (path/'uploads').rename(root/'uploads')
        (path/DB).rename(root/DB)


if __name__ == "__main__":
    import sys
    if len(sys.argv)==3:
        restore(sys.argv[1],Path(sys.argv[2]))
    else:
        print(snapshot(Path(os.getenv("DATA_DIR","data")).resolve(),force=True))
