#!/usr/bin/env bash
cd "$(dirname "$0")"
export MARKET_DATA_MODE=yfinance
exec bash start.sh
