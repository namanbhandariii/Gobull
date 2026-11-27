"""Admin-only announcements and member-only reactions for the GOBULL community.

All write permissions are enforced in SQLite transactions, not by hiding UI controls.
No user-supplied HTML, file uploads, outbound links or free-form member messages.
"""
from __future__ import annotations
import sqlite3
import time
from . import storage

REACTIONS = ('👍', '❤️', '🔥', '👏', '🎯', '💡')

class NotFound(Exception): pass
class Forbidden(Exception): pass
class TooManyRequests(Exception): pass


def schema():
    with storage.conn() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS community_members (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            joined_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS community_posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            author_id INTEGER NOT NULL REFERENCES users(id),
            title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 140),
            body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 3000),
            pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS community_reactions (
            post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            emoji TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY(post_id,user_id)
        );
        CREATE TABLE IF NOT EXISTS community_rate_events (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            action TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_community_feed ON community_posts(pinned DESC,created_at DESC,id DESC);
        CREATE INDEX IF NOT EXISTS idx_community_reactions_post ON community_reactions(post_id);
        CREATE INDEX IF NOT EXISTS idx_community_rate ON community_rate_events(user_id,action,created_at);
        ''')


def _rate(c,uid,action,limit,window):
    now=int(time.time())
    c.execute('DELETE FROM community_rate_events WHERE created_at<?',(now-86400,))
    n=c.execute('SELECT COUNT(*) FROM community_rate_events WHERE user_id=? AND action=? AND created_at>=?',(uid,action,now-window)).fetchone()[0]
    if n>=limit: raise TooManyRequests('Too many requests. Please try again later.')
    c.execute('INSERT INTO community_rate_events(user_id,action,created_at) VALUES(?,?,?)',(uid,action,now))


def _membership(c,uid):
    return bool(c.execute('SELECT 1 FROM community_members WHERE user_id=?',(uid,)).fetchone())


def membership(uid):
    with storage.conn() as c: return _membership(c,uid)


def join(uid):
    with storage.transaction() as c:
        _rate(c,uid,'membership',6,3600)
        c.execute('INSERT OR IGNORE INTO community_members(user_id,joined_at) VALUES(?,?)',(uid,int(time.time())))
        storage.audit(c,uid,'community_join','')
    return {'joined':True}


def leave(uid):
    with storage.transaction() as c:
        _rate(c,uid,'membership',6,3600)
        c.execute('DELETE FROM community_members WHERE user_id=?',(uid,))
        c.execute('DELETE FROM community_reactions WHERE user_id=?',(uid,))
        storage.audit(c,uid,'community_leave','')
    return {'joined':False}


def publish(uid,role,title,body):
    if role!='admin': raise Forbidden('Only administrators can publish community announcements.')
    title=title.strip(); body=body.strip()
    if not (1<=len(title)<=140 and 1<=len(body)<=3000): raise ValueError('Title or message length is invalid.')
    now=int(time.time())
    with storage.transaction() as c:
        _rate(c,uid,'post',20,3600)
        cur=c.execute('INSERT INTO community_posts(author_id,title,body,created_at,updated_at) VALUES(?,?,?,?,?)',(uid,title,body,now,now))
        storage.audit(c,uid,'community_publish',str(cur.lastrowid))
        return {'id':cur.lastrowid}


def remove(uid,role,pid):
    if role!='admin': raise Forbidden('Only administrators can remove announcements.')
    with storage.transaction() as c:
        _rate(c,uid,'manage',30,3600)
        result=c.execute('DELETE FROM community_posts WHERE id=?',(pid,))
        if not result.rowcount: raise NotFound('Announcement not found.')
        storage.audit(c,uid,'community_delete',str(pid))
    return {'ok':True}


def pin(uid,role,pid,pinned):
    if role!='admin': raise Forbidden('Only administrators can manage pinned announcements.')
    with storage.transaction() as c:
        _rate(c,uid,'manage',30,3600)
        result=c.execute('UPDATE community_posts SET pinned=?,updated_at=? WHERE id=?',(int(pinned),int(time.time()),pid))
        if not result.rowcount: raise NotFound('Announcement not found.')
        storage.audit(c,uid,'community_pin',str(pid)+':'+str(pinned))
    return {'ok':True}


def react(uid,pid,emoji):
    if emoji is not None and emoji not in REACTIONS: raise ValueError('Unsupported reaction.')
    with storage.transaction() as c:
        if not _membership(c,uid): raise Forbidden('Join the community to react.')
        if not c.execute('SELECT 1 FROM community_posts WHERE id=?',(pid,)).fetchone(): raise NotFound('Announcement not found.')
        _rate(c,uid,'react',25,60)
        if emoji is None:
            c.execute('DELETE FROM community_reactions WHERE post_id=? AND user_id=?',(pid,uid))
        else:
            c.execute('INSERT INTO community_reactions(post_id,user_id,emoji,created_at) VALUES(?,?,?,?) ON CONFLICT(post_id,user_id) DO UPDATE SET emoji=excluded.emoji,created_at=excluded.created_at',(pid,uid,emoji,int(time.time())))
    return {'ok':True}


def feed(uid,page=0,limit=20):
    page=max(0,min(int(page),10000));limit=max(1,min(int(limit),30))
    with storage.conn() as c:
        member=_membership(c,uid)
        total=c.execute('SELECT COUNT(*) FROM community_posts').fetchone()[0]
        members=c.execute('SELECT COUNT(*) FROM community_members').fetchone()[0]
        posts=storage.rows(c.execute('''
            SELECT p.id,p.title,p.body,p.pinned,p.created_at,p.updated_at,u.name AS author,
                   (SELECT emoji FROM community_reactions r WHERE r.post_id=p.id AND r.user_id=?) AS my_reaction
            FROM community_posts p JOIN users u ON u.id=p.author_id
            ORDER BY p.pinned DESC,p.created_at DESC,p.id DESC LIMIT ? OFFSET ?
        ''',(uid,limit,page*limit)))
        if posts:
            ids=[p['id'] for p in posts]
            placeholders=','.join('?' for _ in ids)
            count_rows=c.execute('SELECT post_id,emoji,COUNT(*) AS amount FROM community_reactions WHERE post_id IN ('+placeholders+') GROUP BY post_id,emoji',ids).fetchall()
            counts={pid:{} for pid in ids}
            for r in count_rows: counts[r['post_id']][r['emoji']]=r['amount']
            for p in posts: p['reactions']=counts[p['id']]
    return {'joined':member,'member_count':members,'total':total,'page':page,'limit':limit,'posts':posts,'allowed_reactions':list(REACTIONS)}
