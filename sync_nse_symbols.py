"""Update local SQLite NSE equity directory using official NSE EQUITY_L.csv.

Usage:
  python sync_nse_symbols.py
  python sync_nse_symbols.py --csv path/to/EQUITY_L.csv
"""
import argparse
from pathlib import Path
from app import storage, instrument_catalog as catalog

def main():
    parser = argparse.ArgumentParser(description='Import NSE equity directory without modifying trading accounts')
    parser.add_argument('--csv', type=Path, help='Official EQUITY_L.csv downloaded using the NSE website')
    args = parser.parse_args()
    storage.init_db()
    try:
        result = (catalog.import_csv(args.csv.read_bytes(), source=str(args.csv.resolve()))
                  if args.csv else catalog.sync_from_nse())
    except Exception as exc:
        raise SystemExit(f'Symbol refresh failed: {exc}\nExisting directory and user accounts were not changed.')
    print(f"Imported {result['entries']} NSE securities from {result['source']}.")

if __name__ == '__main__': main()
