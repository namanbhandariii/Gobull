"""Offline tests for official NSE CSV import, safe replacement, discovery, and yfinance mapping."""
import os
import tempfile
from pathlib import Path

from app import instrument_catalog as cat, market, storage, yahoo_data


def make_csv(n=1100):
    rows=['SYMBOL,NAME OF COMPANY,SERIES,DATE OF LISTING,PAID UP VALUE,MARKET LOT,ISIN NUMBER,FACE VALUE']
    for idx in range(n):
        symbol=f'GTEST{idx:05d}'
        isin=f'INE{idx:09d}'
        rows.append(f'{symbol},GOBULL Example Company {idx},EQ,01-JAN-2020,10,1,{isin},10')
    return '\n'.join(rows)


def test_directory_sync_and_lookup(monkeypatch):
    original = storage.DATABASE_PATH
    try:
        storage.DATABASE_PATH = str(Path(tempfile.mkdtemp())/'market.db')
        storage.init_db()
        data=make_csv()
        result=cat.import_csv(data,source='offline test fixture')
        assert result['ready'] and result['entries']==1100
        matches=cat.search('GTEST00019')
        assert matches[0]['symbol']=='GTEST00019'
        assert matches[0]['yahoo_symbol']=='GTEST00019.NS'
        assert matches[0]['ltp'] is None
        inst=market.instrument('GTEST00019')
        assert inst['type']=='EQUITY' and inst['exchange']=='NSE'
        assert yahoo_data.symbol_to_yahoo('GTEST00019')=='GTEST00019.NS'
        assert not cat.get('NOT_IN_NSE')
        try:cat.import_csv(b'<html>Rate limited</html>')
        except ValueError:pass
        else:raise AssertionError('HTML must not be imported')
        assert cat.status()['entries']==1100
    finally:
        storage.DATABASE_PATH=original


def test_small_or_invalid_master_is_rejected():
    data=make_csv(1)
    try:cat.parse_csv(data)
    except ValueError:pass
    else:raise AssertionError('partial official master should fail')
    assert len(cat.parse_csv(data,allow_small=True))==1
    try:cat.parse_csv('SYMBOL,SERIES\nBAD,EQ')
    except ValueError:pass
    else:raise AssertionError('missing official NSE CSV columns')
