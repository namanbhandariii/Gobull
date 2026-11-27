"""First registered account owns the administrator role on a fresh install."""
import os
import tempfile
import threading
from pathlib import Path
from app import storage


def test_first_registered_user_is_admin_and_following_are_regular(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(storage, 'DATABASE_PATH', str(Path(td) / 'first.db'))
        monkeypatch.setenv('ADMIN_EMAIL', 'should-not-be-created@example.com')
        monkeypatch.setenv('ADMIN_PASSWORD', 'password-from-old-config')
        storage.init_db()
        with storage.conn() as c:
            assert c.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 0
        token1 = storage.register('owner@example.com', 'Owner', 'safePassword123')
        token2 = storage.register('member@example.com', 'Member', 'safePassword123')
        assert storage.get_user(token1)['role'] == 'admin'
        assert storage.get_user(token2)['role'] == 'user'
        storage.init_db()
        with storage.conn() as c:
            assert c.execute("SELECT role FROM users WHERE email='owner@example.com'").fetchone()[0] == 'admin'
            assert c.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 2


def test_simultaneous_first_signups_only_one_admin(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(storage, 'DATABASE_PATH', str(Path(td) / 'race.db'))
        storage.init_db()
        tokens = []
        errors = []
        gate = threading.Barrier(5)
        def signup(i):
            try:
                gate.wait(timeout=5)
                tokens.append(storage.register(f'user{i}@example.com', 'User', 'safePassword123'))
            except Exception as e:
                errors.append(e)
        threads = [threading.Thread(target=signup, args=(i,)) for i in range(5)]
        for thread in threads: thread.start()
        for thread in threads: thread.join()
        assert not errors, errors
        assert len(tokens) == 5
        assert sum(storage.get_user(token)['role'] == 'admin' for token in tokens) == 1
