#!/usr/bin/env python3
"""
Test that old schema database can be upgraded to new schema.
Run with: python -m tools.test_migration
"""

import os
import sys
import tempfile
import sqlite3
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))


def create_old_schema_db(db_path):
    """Create a database with the OLD schema (before our migrations)."""
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    
    # Create old gen_jobs without new columns
    c.execute("""
        CREATE TABLE IF NOT EXISTS gen_jobs (
            key TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            error TEXT,
            updated_at REAL NOT NULL
        );
    """)
    
    # Insert some test data
    c.execute("INSERT INTO gen_jobs (key, status, error, updated_at) VALUES ('test:topic', 'pending', NULL, 1234567890)")
    
    # Create other tables from schema (simplified)
    c.execute("""
        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            grade TEXT NOT NULL,
            struggles TEXT NOT NULL DEFAULT '[]',
            confidence TEXT,
            style TEXT,
            curriculum TEXT NOT NULL DEFAULT 'kcse',
            email TEXT,
            password_hash TEXT,
            birth_date TEXT,
            avatar TEXT,
            failed INTEGER NOT NULL DEFAULT 0,
            locked_until REAL NOT NULL DEFAULT 0,
            created_at REAL NOT NULL
        );
    """)
    
    conn.commit()
    conn.close()


def _columns(conn, table):
    """Get column names for a table."""
    c = conn.cursor()
    c.execute(f"PRAGMA table_info({table})")
    return [row[1] for row in c.fetchall()]


def migrate_gen_jobs_raw(conn):
    """Add segments, current_segment, lesson_json columns to gen_jobs."""
    for col, ddl in (("segments", "TEXT"), ("current_segment", "INTEGER"), ("lesson_json", "TEXT")):
        if col not in _columns(conn, "gen_jobs"):
            print(f"Adding column {col} to gen_jobs...")
            conn.execute(f"ALTER TABLE gen_jobs ADD COLUMN {col} {ddl}")
        else:
            print(f"Column {col} already exists in gen_jobs")


def migrate_narration_queue_raw(conn):
    """Create narration_queue table if it doesn't exist."""
    tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    table_names = [t[0] for t in tables]
    
    if "narration_queue" not in table_names:
        print("Creating narration_queue table...")
        conn.execute("""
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
            )
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_narration_queue_status ON narration_queue (status, updated_at)
        """)
    else:
        print("narration_queue table already exists")


def test_migration():
    """Test that migration works on old schema."""
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        
        # Create old schema
        create_old_schema_db(db_path)
        
        # Verify old schema
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute("PRAGMA table_info(gen_jobs)")
        cols = [row[1] for row in c.fetchall()]
        print(f"Before migration, gen_jobs columns: {cols}")
        assert "segments" not in cols
        assert "current_segment" not in cols
        assert "lesson_json" not in cols
        conn.close()
        
        # Run migration directly on raw connection
        conn = sqlite3.connect(db_path)
        migrate_gen_jobs_raw(conn)
        migrate_narration_queue_raw(conn)
        conn.close()
        
        # Check new schema
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute("PRAGMA table_info(gen_jobs)")
        cols = [row[1] for row in c.fetchall()]
        print(f"After migration, gen_jobs columns: {cols}")
        assert "segments" in cols, "segments column missing"
        assert "current_segment" in cols, "current_segment column missing"
        assert "lesson_json" in cols, "lesson_json column missing"
        
        # Check narration_queue table exists
        c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='narration_queue'")
        assert c.fetchone() is not None, "narration_queue table not created"
        print("narration_queue table exists")
        
        # Verify existing data preserved
        c.execute("SELECT * FROM gen_jobs WHERE key='test:topic'")
        row = c.fetchone()
        assert row is not None, "Test data lost during migration"
        print("Existing data preserved")
        
        conn.close()
        print("\n✓ Migration test PASSED")


if __name__ == "__main__":
    test_migration()