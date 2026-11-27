"""Community role escalation, isolation, reaction and moderation checks."""
from fastapi.testclient import TestClient
from app.main import app


def signup(c,email):
    r=c.post('/api/auth/register',json={'email':email,'name':'A Member','password':'strongPassword123'})
    assert r.status_code==200,r.text
    return {'Authorization':'Bearer '+r.json()['token']}, r.json()['user']


def test_community_permissions_and_reactions():
    with TestClient(app) as c:
        ah,admin=signup(c,'community_admin@example.com')
        uh,user=signup(c,'community_user@example.com')
        otherh,other=signup(c,'community_other@example.com')
        # First registrant in suite may not be admin: current suite fixture starts other accounts.
        with __import__('app.storage',fromlist=['conn']).conn() as db:
            db.execute("UPDATE users SET role='admin' WHERE id=?",(admin['id'],))
        assert c.get('/api/community').status_code==401
        assert c.post('/api/community/posts',headers=uh,json={'title':'Cannot','body':'Publish'}).status_code==403
        assert c.delete('/api/community/posts/123',headers=uh).status_code==403
        assert c.put('/api/community/posts/123/pin',headers=uh,json={'pinned':True}).status_code==403
        assert c.post('/api/community/posts',headers=ah,json={'title':'','body':'ok'}).status_code==422
        publish=c.post('/api/community/posts',headers=ah,json={'title':'Welcome & hello','body':'<img src=x onerror=alert(1)> It is only text.'})
        assert publish.status_code==201,publish.text
        pid=publish.json()['id']
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':'👍'}).status_code==403
        assert c.post('/api/community/join',headers=uh).status_code==200
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':'👎'}).status_code==422
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':'👍'}).status_code==200
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':'❤️'}).status_code==200
        feed=c.get('/api/community',headers=uh).json()
        post=next(p for p in feed['posts'] if p['id']==pid)
        assert post['reactions']=={'❤️':1} and post['my_reaction']=='❤️'
        assert post['body']=='<img src=x onerror=alert(1)> It is only text.'
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':None}).status_code==200
        assert c.put(f'/api/community/posts/{pid}/pin',headers=ah,json={'pinned':True}).status_code==200
        assert c.post('/api/community/leave',headers=uh).json()['joined'] is False
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=otherh,json={'emoji':'👍'}).status_code==403
        assert c.delete(f'/api/community/posts/{pid}',headers=ah).status_code==200
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=uh,json={'emoji':'👍'}).status_code==403
        assert c.get('/api/community',headers=uh).json()['total']>=0


def test_community_reaction_rate_limit():
    with TestClient(app) as c:
        h,u=signup(c,'community_flood@example.com')
        assert c.post('/api/community/join',headers=h).status_code==200
        # Use existing post, or create one through a separately granted test administrator.
        with __import__('app.storage',fromlist=['transaction']).transaction() as db:
            db.execute("UPDATE users SET role='admin' WHERE id=?",(u['id'],))
        post=c.post('/api/community/posts',headers=h,json={'title':'Reaction test','body':'Hello'})
        assert post.status_code==201,post.text
        pid=post.json()['id']
        for _ in range(25):
            assert c.put(f'/api/community/posts/{pid}/reaction',headers=h,json={'emoji':'👍'}).status_code==200
        assert c.put(f'/api/community/posts/{pid}/reaction',headers=h,json={'emoji':'❤️'}).status_code==429
