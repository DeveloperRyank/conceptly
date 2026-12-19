#!/usr/bin/env python3
"""
Database migration script for Conceptly.
Run once at deploy time or manually: python -m tools.migrate

Idempotent: safe to run multiple times.
"""

import os
import sys
import sqlite3
from pathlib import Path

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from profile import _conn, PG, _NUM, _tables


def migrate_gen_jobs(c):
    """Add segments, current_segment, lesson_json columns to gen_jobs."""
    for col, ddl in (("segments", "TEXT"), ("current_segment", "INTEGER"), ("lesson_json", "TEXT")):
        if col not in c.columns("gen_jobs"):
            print(f"Adding column {col} to gen_jobs...")
            c.execute(f"ALTER TABLE gen_jobs ADD COLUMN {col} {ddl}")
        else:
            print(f"Column {col} already exists in gen_jobs")


def migrate_narration_queue(c):
    """Create narration_queue table if it doesn't exist."""
    if "narration_queue" not in _tables(c):
        print("Creating narration_queue table...")
        if PG:
            c.script("""
                CREATE TABLE narration_queue (
                    id SERIAL PRIMARY KEY,
                    cache_key TEXT UNIQUE NOT NULL,
                    text TEXT NOT NULL,
                    voice TEXT NOT NULL,
                    pitch TEXT NOT NULL,
                    rate TEXT NOT NULL,
                    script_version TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    audio_blob_url TEXT,
                    boundaries TEXT,
                    error TEXT,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    created_at DOUBLE PRECISION NOT NULL,
                    updated_at DOUBLE PRECISION NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_narration_queue_status ON narration_queue (status, updated_at);
            """)
        else:
            c.script("""
                CREATE TABLE narration_queue (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cache_key TEXT UNIQUE NOT NULL,
                    text TEXT NOT NULL,
                    voice TEXT NOT NULL,
                    pitch TEXT NOT NULL,
                    rate TEXT NOT NULL,
                    script_version TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    audio_blob_url TEXT,
                    boundaries TEXT,
                    error TEXT,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_narration_queue_status ON narration_queue (status, updated_at);
            """)
    else:
        print("narration_queue table already exists")


def main():
    print("Running Conceptly database migrations...")
    with _conn() as c:
        migrate_gen_jobs(c)
        migrate_narration_queue(c)
    print("Migrations complete!")


if __name__ == "__main__":
    main()