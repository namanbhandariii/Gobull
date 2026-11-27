"""Unit tests for the PostgreSQL / Supabase compatibility adapter in app/storage.py."""
from app import storage


def test_database_url_detection_and_postgres_scheme(monkeypatch):
    monkeypatch.delenv('DATABASE_URL', raising=False)
    assert storage.is_postgres() is False

    monkeypatch.setenv('DATABASE_URL', 'postgres://user:pass@host:5432/postgres')
    assert storage.database_url().startswith('postgresql://')
    assert storage.is_postgres() is True


def test_sql_translation_handles_sqlite_constructs():
    assert storage._translate_sql('BEGIN IMMEDIATE') == 'BEGIN'
    assert storage._translate_sql('PRAGMA foreign_keys=ON') == ''
    assert 'SERIAL PRIMARY KEY' in storage._translate_sql('CREATE TABLE t(id INTEGER PRIMARY KEY AUTOINCREMENT, v REAL)')
    assert 'DOUBLE PRECISION' in storage._translate_sql('CREATE TABLE t(id INTEGER PRIMARY KEY AUTOINCREMENT, v REAL)')
    assert storage._translate_sql("SELECT * FROM users WHERE email=? AND note='?'") == "SELECT * FROM users WHERE email=%s AND note='?'"
    assert storage._translate_sql('INSERT OR IGNORE INTO watchlists(user_id,symbol) VALUES(?,?)') == 'INSERT INTO watchlists(user_id,symbol) VALUES(%s,%s) ON CONFLICT DO NOTHING'
    assert storage._translate_sql('SELECT symbol FROM watchlists WHERE user_id=? ORDER BY rowid') == 'SELECT symbol FROM watchlists WHERE user_id=%s ORDER BY ctid'


def test_pg_row_supports_both_index_and_dict_conversion():
    r = storage._PgRow({'id': 42, 'email': 'trader@example.com'})
    assert r[0] == 42
    assert r[1] == 'trader@example.com'
    assert r['email'] == 'trader@example.com'
    assert dict(r) == {'id': 42, 'email': 'trader@example.com'}
