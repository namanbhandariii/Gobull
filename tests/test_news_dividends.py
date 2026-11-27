from datetime import datetime
from zoneinfo import ZoneInfo
from app import news_dividends as nd

def test_quarter_bounds():
    a,b=nd.quarter_bounds(datetime(2026,11,23,tzinfo=ZoneInfo('Asia/Kolkata')))
    assert (str(a),str(b))==('2026-10-01','2026-12-31')

def test_feed_parser_does_not_follow_external_links():
    feed=b'''<rss><channel><item><title>Market &amp; shares</title><link>https://www.livemint.com/markets/story-123</link><description><![CDATA[<b>Short text</b> about the market.]]></description><pubDate>Mon, 23 Nov 2026 07:00:00 +0530</pubDate></item><item><title>Fake</title><link>https://evil.example/malware</link></item></channel></rss>'''
    rows=nd.parse_feed(feed,'Livemint','livemint.com')
    assert len(rows)==1
    assert rows[0]['title']=='Market & shares'
    assert rows[0]['description']=='Short text about the market.'
    assert rows[0]['published_at']>0

def test_only_real_dividend_dates():
    start,end=nd.quarter_bounds(datetime(2026,11,23,tzinfo=ZoneInfo('Asia/Kolkata')))
    rows=nd.parse_actions([
        {'symbol':'ABC','comp':'ABC Ltd','subject':'Interim Dividend - Rs 2 Per Share','exDate':'25-Nov-2026','recDate':'26-Nov-2026'},
        {'symbol':'XYZ','subject':'Stock Split','exDate':'25-Nov-2026'},
        {'symbol':'OUT','subject':'Dividend','exDate':'10-Sep-2026'}],start,end)
    assert len(rows)==1
    assert rows[0]['payment_date'] is None
    assert rows[0]['record_date']=='2026-11-26'

def test_disallow_unsafe_links():
    assert nd.safe_link('javascript:alert(1)','nseindia.com') is None
    assert nd.safe_link('https://nseindia.com.bad.org/x','nseindia.com') is None
