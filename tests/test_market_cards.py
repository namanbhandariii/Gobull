from datetime import date, timedelta
from app.market_insights import summarize_equity, summarize_sector, build_snapshot


def test_daily_return_and_rolling_high_low():
    day=date(2026,11,24)
    rows=[(day-timedelta(days=300-i),100.0,110.0,90.0) for i in range(180)]
    rows.extend([(day-timedelta(days=1),100.0,102.0,98.0),(day,105.0,110.0,102.0)])
    result=summarize_equity('EXAMPLE',rows,day)
    assert result['change_pct']==5.0
    assert result['at_high'] is True
    assert result['at_low'] is False


def test_sector_previous_month_close_anchor():
    rows=[(date(2026,10,29),100,101,99),(date(2026,10,30),110,111,109),
          (date(2026,11,2),111,112,109),(date(2026,11,24),121,122,120)]
    result=summarize_sector('Nifty Test',rows,date(2026,11,24))
    assert result['return_pct']==10.0
    assert result['base_day']=='2026-10-30'


def test_missing_history_never_creates_fake_rankings():
    result=build_snapshot(fetch=lambda _:[],clock=date(2026,11,24))
    assert result['gainers']==[]
    assert result['best_sector'] is None
    assert result['high_count']==0
    assert result['coverage']['equities_with_prices']==0
