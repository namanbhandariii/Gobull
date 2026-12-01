"""Read-only official-source headline and corporate-action previews.

No full articles are copied. Network failure is explicitly reported. Do not use
publisher feeds in a commercial service without the publisher's permission.
"""
from __future__ import annotations
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from threading import Lock
from time import monotonic
from urllib.parse import urlparse
from xml.etree import ElementTree as ET
import logging, re, os
from zoneinfo import ZoneInfo
import httpx

log=logging.getLogger(__name__)
TZ=ZoneInfo('Asia/Kolkata')
SOURCES={
 'NSE': ('https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml','nseindia.com'),
 'BSE': ('https://www.bseindia.com/data/xml/announcements.xml','bseindia.com'),
 'Moneycontrol': ('https://www.moneycontrol.com/rss/latestnews.xml','moneycontrol.com'),
 'Livemint': ('https://www.livemint.com/rss/markets','livemint.com'),
 'Economic Times': ('https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms','economictimes.indiatimes.com'),
}
ACTIONS_RSS='https://nsearchives.nseindia.com/content/RSS/Corporate_action.xml'
ACTIONS_PAGE='https://www.nseindia.com/companies-listing/corporate-filings-actions'
BSE_ACTIONS='https://www.bseindia.com/corporates/corporate_act.aspx'
_lock=Lock()
_cache={}
class _Strip(HTMLParser):
 def __init__(self): super().__init__(convert_charrefs=True);self.parts=[]
 def handle_data(self,d): self.parts.append(d)
def plain(s,max_len=180):
 p=_Strip()
 try:p.feed(s or '')
 except Exception:return ''
 return re.sub(r'\s+',' ',' '.join(p.parts)).strip()[:max_len]
def safe_link(url,expected):
 try:
  u=urlparse((url or '').strip())
  host=(u.hostname or '').lower()
  if u.scheme not in ('https','http') or not (host==expected or host.endswith('.'+expected)):return None
  return url
 except ValueError:return None
def _tag(el,name):
 for child in el:
  if child.tag.split('}')[-1].lower()==name.lower(): return (child.text or '').strip()
 return ''
def parse_feed(blob,source,host,limit=45):
 if isinstance(blob,(bytes,bytearray)):
  head=blob[:4096].upper()
  if b'<!DOCTYPE' in head or b'<!ENTITY' in head: raise ValueError('Unsafe XML declaration rejected')
 elif isinstance(blob,str):
  head=blob[:4096].upper()
  if '<!DOCTYPE' in head or '<!ENTITY' in head: raise ValueError('Unsafe XML declaration rejected')
 root=ET.fromstring(blob)
 entries=[]
 for item in root.iter():
  if item.tag.split('}')[-1].lower() not in ('item','entry'):continue
  title=plain(_tag(item,'title'),220)
  url=_tag(item,'link')
  if not url:
   for child in item:
    if child.tag.split('}')[-1]=='link':url=child.attrib.get('href','');break
  url=safe_link(url,host)
  if not title or not url:continue
  description=plain(_tag(item,'description') or _tag(item,'summary'),200)
  raw_date=_tag(item,'pubDate') or _tag(item,'published') or _tag(item,'updated')
  timestamp=None
  try:
   dt=parsedate_to_datetime(raw_date)
   if dt.tzinfo: timestamp=int(dt.timestamp())
  except Exception:
   try:timestamp=int(datetime.fromisoformat(raw_date.replace('Z','+00:00')).timestamp())
   except Exception:pass
  entries.append({'source':source,'title':title,'description':description,'url':url,'published_at':timestamp})
  if len(entries)>=limit:break
 return entries

def quarter_bounds(now=None):
 now=(now or datetime.now(TZ)).astimezone(TZ)
 start_month=((now.month-1)//3)*3+1
 start=now.date().replace(month=start_month,day=1)
 end=(start.replace(year=start.year+1,month=1) if start_month==10 else start.replace(month=start_month+3))-timedelta(days=1)
 return start,end

def _parse_date(value):
 if not value:return None
 v=re.sub(r'\s+',' ',str(value).strip())
 for fmt in ('%d-%b-%Y','%d-%B-%Y','%d-%m-%Y','%Y-%m-%d','%d/%m/%Y','%d %b %Y','%d %B %Y'):
  try:return datetime.strptime(v,fmt).date()
  except ValueError:pass
 return None

def parse_actions(rows,start,end):
 out=[];seen=set()
 for row in rows:
  if not isinstance(row,dict):continue
  subject=plain(str(row.get('subject') or row.get('purpose') or ''),200)
  if 'dividend' not in subject.lower():continue
  ex=_parse_date(row.get('exDate') or row.get('ex_date'))
  record=_parse_date(row.get('recDate') or row.get('recordDate') or row.get('record_date'))
  if not any(d and start<=d<=end for d in (ex,record)):continue
  symbol=plain(str(row.get('symbol') or ''),35)
  company=plain(str(row.get('comp') or row.get('company') or symbol),120)
  if not symbol and not company:continue
  key=(symbol,subject,ex,record)
  if key in seen:continue
  seen.add(key)
  # Actual payout date is NOT ex-date or record date; never guess it.
  payout=_parse_date(row.get('paymentDate') or row.get('payDate') or row.get('dividendPaymentDate'))
  out.append({'symbol':symbol,'company':company,'purpose':subject,'ex_date':ex.isoformat() if ex else None,'record_date':record.isoformat() if record else None,'payment_date':payout.isoformat() if payout else None,'source':'NSE','url':ACTIONS_PAGE})
 return sorted(out,key=lambda a:(a['ex_date'] or a['record_date'] or '9999',a['symbol']))

def _get(url,client):
 response=client.get(url,headers={'User-Agent':'Mozilla/5.0 (compatible; TradePilotResearch/1.0)','Accept':'application/rss+xml, application/xml, application/json, text/xml, */*'},follow_redirects=True)
 response.raise_for_status()
 if len(response.content)>3_000_000:raise ValueError('Feed size limit reached')
 return response

def _load_news():
 results=[];health={}
 with httpx.Client(timeout=8) as client:
  for name,(url,host) in SOURCES.items():
   try:
    items=parse_feed(_get(url,client).content,name,host)
    if not items:raise ValueError('No recognised article entries')
    results+=items;health[name]='ok'
   except Exception as e:
    health[name]='unavailable';log.info('News feed %s unavailable: %s',name,e)
 seen=set();out=[]
 for item in sorted(results,key=lambda x:x['published_at'] or 0,reverse=True):
  key=item['url'].split('?')[0]
  if key in seen:continue
  seen.add(key);out.append(item)
 return {'items':out[:130],'source_status':health,'updated_at':datetime.now(TZ).isoformat()}

def _load_dividends():
 start,end=quarter_bounds()
 rows=[];status='unavailable'
 # NSE's public API is not a licensed/guaranteed service and may require cookies.
 try:
  with httpx.Client(timeout=10,follow_redirects=True,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36','Accept':'application/json','Referer':'https://www.nseindia.com/'}) as client:
   try:client.get('https://www.nseindia.com/',timeout=6)
   except Exception:pass
   response=client.get('https://www.nseindia.com/api/corporates-corporateActions',params={'index':'equities','from_date':start.strftime('%d-%m-%Y'),'to_date':end.strftime('%d-%m-%Y')})
   response.raise_for_status()
   data=response.json()
   if isinstance(data,list):rows=data;status='ok'
   elif isinstance(data,dict) and isinstance(data.get('data'),list):rows=data['data'];status='ok'
   else:raise ValueError('Unexpected data format')
 except Exception as e:log.info('NSE corporate actions endpoint unavailable: %s',e)
 # Best-effort fallback: the official NSE RSS feed usually contains recent actions only.
 if status!='ok':
  try:
   with httpx.Client(timeout=8) as client: raw=_get(ACTIONS_RSS,client).content
   entries=parse_feed(raw,'NSE','nseindia.com',limit=200)
   # RSS often lacks structured ex/record dates: do not infer any dates.
   log.info('NSE corporate-actions RSS reachable (%s items); no verified date fields; omitting.',len(entries))
  except Exception:pass
 out=parse_actions(rows,start,end)
 return {'quarter':f'Q{(start.month-1)//3+1} {start.year}','start':start.isoformat(),'end':end.isoformat(),'items':out,'status':status,'updated_at':datetime.now(TZ).isoformat(),'source_links':{'NSE':ACTIONS_PAGE,'BSE':BSE_ACTIONS},'notice':'Ex-date and record date are not payout dates. Payment dates appear only if explicitly supplied by the exchange.'}

_fetch_locks={'news':Lock(),'dividends':Lock()}

def cached(kind,force=False):
 if kind not in ('news','dividends'):raise ValueError('Invalid feed')
 with _lock:
  existing=_cache.get(kind)
  if existing and not force and monotonic()-existing[0]<900:return existing[1]
 with _fetch_locks[kind]:
  with _lock:
   existing=_cache.get(kind)
   if existing and not force and monotonic()-existing[0]<900:return existing[1]
  data=_load_news() if kind=='news' else _load_dividends()
  with _lock:_cache[kind]=(monotonic(),data)
  return data
