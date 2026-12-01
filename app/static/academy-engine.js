/* GoBull Market Academy — Core Engine: OHLCV validation, deterministic scenario builder, timeframe aggregation, and technical indicators. */
'use strict';

window.AcademyEngine = (function () {
  const TIMEFRAMES = [
    { id: '1m', label: '1m', sec: 60 },
    { id: '5m', label: '5m', sec: 300 },
    { id: '15m', label: '15m', sec: 900 },
    { id: '30m', label: '30m', sec: 1800 },
    { id: '1h', label: '1h', sec: 3600 },
    { id: '4h', label: '4h', sec: 14400 },
    { id: '1d', label: '1d', sec: 86400 },
  ];

  // Mulberry32 deterministic PRNG for reproducible predefined datasets
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function sanitizeCandle(c, prevTime) {
    const open = round2(Math.max(1, Number(c.open)));
    const close = round2(Math.max(1, Number(c.close)));
    const hiRaw = round2(Math.max(open, close, Number(c.high)));
    const loRaw = round2(Math.max(0.5, Math.min(open, close, Number(c.low))));
    const high = Math.max(hiRaw, loRaw);
    const low = Math.min(hiRaw, loRaw);
    const volume = Math.max(0, Math.round(Number(c.volume) || 0));
    let time = Number(c.time);
    if (prevTime != null && time <= prevTime) time = prevTime + 60;
    return { time, open, high, low, close, volume };
  }

  function validateCandles(candles) {
    if (!Array.isArray(candles) || !candles.length) {
      return { valid: false, error: 'Empty candle dataset' };
    }
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (![c.open, c.high, c.low, c.close, c.volume, c.time].every(Number.isFinite)) {
        return { valid: false, error: `Non-finite value at ${i}` };
      }
      if (c.high < Math.max(c.open, c.close)) return { valid: false, error: `Invalid high at ${i}` };
      if (c.low > Math.min(c.open, c.close)) return { valid: false, error: `Invalid low at ${i}` };
      if (c.high < c.low) return { valid: false, error: `High < Low at ${i}` };
      if (c.volume < 0) return { valid: false, error: `Negative volume at ${i}` };
      if (i > 0 && c.time <= candles[i - 1].time) return { valid: false, error: `Non-sequential time at ${i}` };
    }
    return { valid: true, count: candles.length };
  }

  /**
   * Deterministic OHLCV dataset builder from structured market phases.
   * Each phase: { bars, drift, vol, wickTop, wickBot, volMult, shape, overrides }
   * overrides: { [offsetInPhase]: { bodyPct, upperWickPct, lowerWickPct, volMult, closeDelta } }
   */
  function buildScenarioCandles(opts) {
    const {
      id = 'scenario',
      basePrice = 1000,
      startTime = 1764043200, // deterministic educational epoch
      stepSec = 300,
      baseVolume = 45000,
      phases = [],
      candlePatches = {}, // { [globalIndex]: { open?, high?, low?, close?, volume?, bodyRatio?, upperWick?, lowerWick? } }
    } = opts;

    const rng = createRng(hashSeed(id));
    const candles = [];
    let price = basePrice;
    let time = startTime;
    let idx = 0;

    for (const ph of phases) {
      const bars = Math.max(1, ph.bars || 10);
      const drift = Number(ph.drift || 0);
      const vol = Math.max(0.0005, Number(ph.vol || 0.004));
      const wickTop = Number(ph.wickTop ?? 1);
      const wickBot = Number(ph.wickBot ?? 1);
      const volMult = Number(ph.volMult ?? 1);
      const waveAmp = Number(ph.waveAmp ?? 0);
      const waveFreq = Number(ph.waveFreq ?? 0.6);

      for (let j = 0; j < bars; j++) {
        const open = price;
        const noise = (rng() - 0.5) * 2 * vol * price;
        const wave = waveAmp ? Math.sin(j * waveFreq) * waveAmp * price : 0;
        let close = Math.max(2, open + drift * price + noise + wave);

        if (ph.targetEnd && j === bars - 1) {
          close = Math.max(2, ph.targetEnd);
        } else if (ph.clampMin && close < ph.clampMin) {
          close = ph.clampMin + rng() * vol * price * 0.5;
        } else if (ph.clampMax && close > ph.clampMax) {
          close = ph.clampMax - rng() * vol * price * 0.5;
        }

        const bodyHigh = Math.max(open, close);
        const bodyLow = Math.min(open, close);
        const rangeBase = Math.max(Math.abs(close - open), price * vol * 0.45);
        let high = bodyHigh + (0.15 + rng() * 0.65) * rangeBase * wickTop;
        let low = Math.max(1, bodyLow - (0.15 + rng() * 0.65) * rangeBase * wickBot);
        let volume = baseVolume * volMult * (0.65 + rng() * 0.9) * (1 + Math.abs(close - open) / (price * vol + 1e-6) * 0.25);

        const patch = candlePatches[idx];
        let c = { time, open, high, low, close, volume };
        if (patch) {
          if (typeof patch.fn === 'function') {
            c = patch.fn(c, idx, candles);
          } else {
            if (patch.open != null) c.open = patch.open;
            if (patch.close != null) c.close = patch.close;
            if (patch.high != null) c.high = patch.high;
            if (patch.low != null) c.low = patch.low;
            if (patch.volume != null) c.volume = patch.volume;
            if (patch.volMult != null) c.volume *= patch.volMult;
          }
        }

        const clean = sanitizeCandle(c, candles.length ? candles[candles.length - 1].time : null);
        candles.push(clean);
        price = clean.close;
        time = clean.time + stepSec;
        idx++;
      }
    }
    return candles;
  }

  // True OHLCV aggregation by grouping factor
  function aggregateCandles(candles, groupSize) {
    if (!candles || !candles.length || groupSize <= 1) return candles.slice();
    const out = [];
    for (let i = 0; i < candles.length; i += groupSize) {
      const slice = candles.slice(i, i + groupSize);
      if (!slice.length) continue;
      let high = -Infinity;
      let low = Infinity;
      let volume = 0;
      for (const b of slice) {
        if (b.high > high) high = b.high;
        if (b.low < low) low = b.low;
        volume += b.volume;
      }
      out.push(sanitizeCandle({
        time: slice[0].time,
        open: slice[0].open,
        high,
        low,
        close: slice[slice.length - 1].close,
        volume,
      }, out.length ? out[out.length - 1].time : null));
    }
    return out;
  }

  /**
   * Produces a consistent OHLCV series for the requested timeframe.
   * Preserves the scenario's price structure while adjusting bar granularity and timestamps
   * so switching 1m / 5m / 15m / 30m / 1h / 4h / 1d shows distinct, valid candles & indicators.
   */
  function getTimeframeDataset(baseCandles, baseTf, targetTf) {
    if (!baseCandles || !baseCandles.length) return { candles: [], indexMap: [] };
    if (targetTf === baseTf) {
      return {
        candles: baseCandles,
        indexMap: baseCandles.map((_, i) => i),
      };
    }

    const baseInfo = TIMEFRAMES.find(t => t.id === baseTf) || TIMEFRAMES[1];
    const targetInfo = TIMEFRAMES.find(t => t.id === targetTf) || TIMEFRAMES[1];
    const ratio = targetInfo.sec / baseInfo.sec;

    // Higher timeframe: aggregate when ratio <= 6, or resample cleanly to keep >= 24 educational bars
    if (ratio > 1) {
      const group = Math.min(Math.max(2, Math.round(ratio <= 6 ? ratio : Math.min(4, Math.floor(baseCandles.length / 26)))), Math.max(2, Math.floor(baseCandles.length / 20)));
      const out = [];
      const indexMap = [];
      const t0 = baseCandles[0].time;
      for (let i = 0; i < baseCandles.length; i += group) {
        const slice = baseCandles.slice(i, i + group);
        let high = -Infinity, low = Infinity, volume = 0;
        for (const b of slice) {
          if (b.high > high) high = b.high;
          if (b.low < low) low = b.low;
          volume += b.volume;
        }
        const idx = out.length;
        out.push(sanitizeCandle({
          time: t0 + idx * targetInfo.sec,
          open: slice[0].open,
          high,
          low,
          close: slice[slice.length - 1].close,
          volume,
        }, idx ? out[idx - 1].time : null));
        indexMap.push(i + slice.length - 1);
      }
      return { candles: out, indexMap };
    }

    // Lower timeframe: deterministic sub-bar split (each base bar splits into 2 sub-bars with realistic path)
    const subCount = Math.min(3, Math.max(2, Math.round(1 / ratio)));
    const rng = createRng(hashSeed(targetTf + '_' + baseCandles[0].time));
    const out = [];
    const indexMap = [];
    const t0 = baseCandles[0].time;
    for (let i = 0; i < baseCandles.length; i++) {
      const b = baseCandles[i];
      const midPrice = round2(b.open + (b.close - b.open) * (0.35 + rng() * 0.3));
      for (let s = 0; s < subCount; s++) {
        const isFirst = s === 0;
        const isLast = s === subCount - 1;
        const o = isFirst ? b.open : out[out.length - 1].close;
        const c = isLast ? b.close : round2(o + (midPrice - o) * (0.6 + rng() * 0.4));
        const hi = isFirst ? Math.max(o, c, b.high * (s === 0 ? 1 : 0.9995)) : (isLast ? Math.max(o, c, b.high) : Math.max(o, c) + (b.high - Math.max(b.open, b.close)) * 0.4);
        const lo = isFirst ? Math.min(o, c, b.low) : (isLast ? Math.min(o, c, b.low) : Math.min(o, c) - (Math.min(b.open, b.close) - b.low) * 0.4);
        const idx = out.length;
        out.push(sanitizeCandle({
          time: t0 + idx * targetInfo.sec,
          open: o,
          high: hi,
          low: lo,
          close: c,
          volume: Math.round(b.volume / subCount * (0.8 + rng() * 0.4)),
        }, idx ? out[idx - 1].time : null));
        indexMap.push(i);
      }
    }
    return { candles: out, indexMap };
  }

  // ---- Technical Indicators (calculated strictly from OHLCV, respecting warm-up) ----

  function calcSMA(closes, period) {
    const out = new Array(closes.length).fill(null);
    if (closes.length < period) return out;
    let sum = 0;
    for (let i = 0; i < closes.length; i++) {
      sum += closes[i];
      if (i >= period) sum -= closes[i - period];
      if (i >= period - 1) out[i] = round2(sum / period);
    }
    return out;
  }

  function calcEMA(closes, period) {
    const out = new Array(closes.length).fill(null);
    if (closes.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += closes[i];
    let prev = sum / period;
    out[period - 1] = round2(prev);
    const k = 2 / (period + 1);
    for (let i = period; i < closes.length; i++) {
      prev = closes[i] * k + prev * (1 - k);
      out[i] = round2(prev);
    }
    return out;
  }

  function calcRSI(closes, period = 14) {
    const out = new Array(closes.length).fill(null);
    if (closes.length <= period) return out;
    let gainSum = 0, lossSum = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gainSum += diff;
      else lossSum -= diff;
    }
    let avgGain = gainSum / period;
    let avgLoss = lossSum / period;
    const toRsi = (g, l) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
    out[period] = round2(toRsi(avgGain, avgLoss));
    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      out[i] = round2(toRsi(avgGain, avgLoss));
    }
    return out;
  }

  function calcMACD(closes, fast = 12, slow = 26, signalP = 9) {
    const n = closes.length;
    const macd = new Array(n).fill(null);
    const signal = new Array(n).fill(null);
    const hist = new Array(n).fill(null);
    if (n < slow) return { macd, signal, hist };

    const emaF = calcEMA(closes, fast);
    const emaS = calcEMA(closes, slow);
    const macdVals = [];
    const macdIndices = [];
    for (let i = 0; i < n; i++) {
      if (emaF[i] != null && emaS[i] != null) {
        const val = round2(emaF[i] - emaS[i]);
        macd[i] = val;
        macdVals.push(val);
        macdIndices.push(i);
      }
    }
    const sigArr = calcEMA(macdVals, signalP);
    for (let j = 0; j < macdIndices.length; j++) {
      const i = macdIndices[j];
      if (sigArr[j] != null) {
        signal[i] = sigArr[j];
        hist[i] = round2(macd[i] - signal[i]);
      }
    }
    return { macd, signal, hist };
  }

  function calcBollinger(closes, period = 20, mult = 2) {
    const n = closes.length;
    const upper = new Array(n).fill(null);
    const middle = calcSMA(closes, period);
    const lower = new Array(n).fill(null);
    if (n < period) return { upper, middle, lower };

    for (let i = period - 1; i < n; i++) {
      const mean = middle[i];
      let sq = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const d = closes[j] - mean;
        sq += d * d;
      }
      const std = Math.sqrt(sq / period);
      upper[i] = round2(mean + mult * std);
      lower[i] = round2(mean - mult * std);
    }
    return { upper, middle, lower };
  }

  function calcVWAP(candles) {
    const out = new Array(candles.length).fill(null);
    let cumPV = 0;
    let cumV = 0;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const tp = (c.high + c.low + c.close) / 3;
      const v = Math.max(1, c.volume);
      cumPV += tp * v;
      cumV += v;
      out[i] = round2(cumPV / cumV);
    }
    return out;
  }

  function computeIndicators(candles) {
    const closes = candles.map(c => c.close);
    return {
      EMA9: calcEMA(closes, 9),
      EMA21: calcEMA(closes, 21),
      EMA50: calcEMA(closes, 50),
      EMA200: calcEMA(closes, 200),
      SMA20: calcSMA(closes, 20),
      SMA50: calcSMA(closes, 50),
      BB: calcBollinger(closes, 20, 2),
      VWAP: calcVWAP(candles),
      RSI: calcRSI(closes, 14),
      MACD: calcMACD(closes, 12, 26, 9),
    };
  }

  return {
    TIMEFRAMES,
    createRng,
    hashSeed,
    sanitizeCandle,
    validateCandles,
    buildScenarioCandles,
    aggregateCandles,
    getTimeframeDataset,
    calcSMA,
    calcEMA,
    calcRSI,
    calcMACD,
    calcBollinger,
    calcVWAP,
    computeIndicators,
  };
})();
