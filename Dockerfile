FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
RUN useradd --system --create-home --uid 10001 gobull && mkdir -p /app/data && chown -R gobull:gobull /app/data
USER gobull
ENV DATABASE_PATH=/app/data/papertrade.db GOBULL_ENV=production MARKET_DATA_MODE=yfinance YF_STALE_SECONDS=180
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
