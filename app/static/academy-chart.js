/* GoBull Market Academy — Reusable Interactive HTML5 Canvas Candlestick & Indicator Chart Engine */
'use strict';

window.AcademyChart = class AcademyChart {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHover = opts.onHover || null;
    this.candles = [];
    this.visibleCount = 0;
    this.indicators = {};
    this.enabledIndicators = new Set();
    this.annotations = [];
    this.showAnnotations = true;
    this.zoomBars = 56;
    this.scrollOffset = 0; // bars from the right edge of revealed candles
    this.hoverIdx = null;
    this.hoverY = null;
    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartOffset = 0;
    this._raf = 0;
    this._bindEvents();
  }

  _bindEvents() {
    const c = this.canvas;
    this._onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 5 : -5;
      this.zoomBars = Math.max(16, Math.min(Math.max(16, this.visibleCount), this.zoomBars + delta));
      this._clampScroll();
      this.scheduleDraw();
    };
    this._onDown = (e) => {
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartOffset = this.scrollOffset;
      c.style.cursor = 'grabbing';
    };
    this._onMove = (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (this.isDragging && this._layout) {
        const dx = e.clientX - this.dragStartX;
        const pxPerBar = Math.max(4, this._layout.pw / Math.max(1, this._layout.viewLen));
        const shift = Math.round(dx / pxPerBar);
        this.scrollOffset = this.dragStartOffset + shift;
        this._clampScroll();
        this.scheduleDraw();
        return;
      }
      this.hoverY = y;
      this._updateHoverFromX(x);
      this.scheduleDraw();
    };
    this._onUp = () => {
      if (this.isDragging) {
        this.isDragging = false;
        c.style.cursor = 'crosshair';
      }
    };
    this._onLeave = () => {
      this.isDragging = false;
      this.hoverIdx = null;
      this.hoverY = null;
      c.style.cursor = 'crosshair';
      if (this.onHover) this.onHover(null, null, null);
      this.scheduleDraw();
    };

    c.style.cursor = 'crosshair';
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('mousedown', this._onDown);
    window.addEventListener('mousemove', this._onMove);
    window.addEventListener('mouseup', this._onUp);
    c.addEventListener('mouseleave', this._onLeave);

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.scheduleDraw());
      this._ro.observe(c.parentElement || c);
    }
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    const c = this.canvas;
    c.removeEventListener('wheel', this._onWheel);
    c.removeEventListener('mousedown', this._onDown);
    window.removeEventListener('mousemove', this._onMove);
    window.removeEventListener('mouseup', this._onUp);
    c.removeEventListener('mouseleave', this._onLeave);
    if (this._ro) this._ro.disconnect();
  }

  setDataset(candles, indicators, annotations = []) {
    this.candles = candles || [];
    this.indicators = indicators || {};
    this.annotations = annotations || [];
    this.scrollOffset = 0;
    this.hoverIdx = null;
  }

  setState({ visibleCount, enabledIndicators, showAnnotations }) {
    if (visibleCount != null) this.visibleCount = Math.max(1, Math.min(this.candles.length, visibleCount));
    if (enabledIndicators) this.enabledIndicators = new Set(enabledIndicators);
    if (showAnnotations != null) this.showAnnotations = Boolean(showAnnotations);
    this._clampScroll();
    this.scheduleDraw();
  }

  zoomIn() {
    this.zoomBars = Math.max(16, this.zoomBars - 8);
    this._clampScroll();
    this.scheduleDraw();
  }

  zoomOut() {
    this.zoomBars = Math.min(Math.max(24, this.visibleCount), this.zoomBars + 10);
    this._clampScroll();
    this.scheduleDraw();
  }

  resetView() {
    this.zoomBars = 56;
    this.scrollOffset = 0;
    this.scheduleDraw();
  }

  _clampScroll() {
    const maxScroll = Math.max(0, this.visibleCount - Math.min(this.visibleCount, this.zoomBars));
    this.scrollOffset = Math.max(0, Math.min(maxScroll, this.scrollOffset));
  }

  _updateHoverFromX(x) {
    if (!this._layout) return;
    const { left, pw, startIdx, viewLen } = this._layout;
    if (x < left || x > left + pw || viewLen <= 0) {
      this.hoverIdx = null;
      if (this.onHover) this.onHover(null, null, null);
      return;
    }
    const rel = Math.floor(((x - left) / pw) * viewLen);
    const idx = Math.max(startIdx, Math.min(startIdx + viewLen - 1, startIdx + rel));
    this.hoverIdx = idx;
    if (this.onHover) {
      this.onHover(this.candles[idx], idx, this._readIndicatorsAt(idx));
    }
  }

  _readIndicatorsAt(idx) {
    const ind = this.indicators;
    if (!ind) return {};
    return {
      EMA9: ind.EMA9?.[idx] ?? null,
      EMA21: ind.EMA21?.[idx] ?? null,
      EMA50: ind.EMA50?.[idx] ?? null,
      EMA200: ind.EMA200?.[idx] ?? null,
      SMA20: ind.SMA20?.[idx] ?? null,
      SMA50: ind.SMA50?.[idx] ?? null,
      BB_U: ind.BB?.upper?.[idx] ?? null,
      BB_M: ind.BB?.middle?.[idx] ?? null,
      BB_L: ind.BB?.lower?.[idx] ?? null,
      VWAP: ind.VWAP?.[idx] ?? null,
      RSI: ind.RSI?.[idx] ?? null,
      MACD: ind.MACD?.macd?.[idx] ?? null,
      MACD_SIG: ind.MACD?.signal?.[idx] ?? null,
    };
  }

  scheduleDraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this.draw();
    });
  }

  _fmtTime(unix) {
    return new Date(unix * 1000).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  draw() {
    const canvas = this.canvas;
    const box = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : canvas.getBoundingClientRect();
    const w = Math.max(300, Math.floor(box.width));
    const h = Math.max(260, Math.floor(box.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!this.candles.length || this.visibleCount <= 0) return;

    const showRSI = this.enabledIndicators.has('RSI');
    const showMACD = this.enabledIndicators.has('MACD');
    const subCount = (showRSI ? 1 : 0) + (showMACD ? 1 : 0);

    const left = 12;
    const right = 68;
    const top = 18;
    const bottom = 24;
    const pw = w - left - right;
    const totalPlotH = h - top - bottom;
    const subGap = 10;
    const subH = subCount ? Math.min(82, Math.floor(totalPlotH * (subCount === 2 ? 0.2 : 0.24))) : 0;
    const priceH = totalPlotH - subCount * (subH + subGap);

    const endIdx = Math.max(1, this.visibleCount - this.scrollOffset);
    const viewLen = Math.min(endIdx, Math.max(16, this.zoomBars));
    const startIdx = Math.max(0, endIdx - viewLen);
    const slice = this.candles.slice(startIdx, endIdx);
    this._layout = { left, pw, startIdx, endIdx, viewLen, top, priceH, w, h };

    // Price range including overlays & visible annotations
    let lo = Infinity, hi = -Infinity;
    let maxVol = 1;
    for (let i = startIdx; i < endIdx; i++) {
      const b = this.candles[i];
      if (b.low < lo) lo = b.low;
      if (b.high > hi) hi = b.high;
      if (b.volume > maxVol) maxVol = b.volume;
      if (this.enabledIndicators.has('BB') && this.indicators.BB) {
        const u = this.indicators.BB.upper[i], l = this.indicators.BB.lower[i];
        if (u != null && u > hi) hi = u;
        if (l != null && l < lo) lo = l;
      }
      for (const k of ['EMA9', 'EMA21', 'EMA50', 'EMA200', 'SMA20', 'SMA50', 'VWAP']) {
        if (this.enabledIndicators.has(k) && this.indicators[k]?.[i] != null) {
          const v = this.indicators[k][i];
          if (v > hi) hi = v;
          if (v < lo) lo = v;
        }
      }
    }
    const pad = Math.max((hi - lo) * 0.08, 1);
    lo -= pad;
    hi += pad;
    const span = hi - lo || 1;
    const yPrice = (v) => top + ((hi - v) / span) * priceH;
    const xAt = (globalIdx) => left + ((globalIdx - startIdx) + 0.5) * (pw / viewLen);
    const barW = pw / viewLen;

    // 1. Grid & Price Axis
    ctx.font = '10px "Space Grotesk", Arial, sans-serif';
    for (let i = 0; i <= 5; i++) {
      const yy = top + (priceH * i) / 5;
      ctx.strokeStyle = '#1f2b3f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(left + pw, yy);
      ctx.stroke();
      ctx.fillStyle = '#8395aa';
      ctx.textAlign = 'left';
      ctx.fillText((hi - (span * i) / 5).toFixed(2), left + pw + 6, yy + 3);
    }

    // 2. Volume Histogram (bottom 16% of price pane)
    const volH = priceH * 0.16;
    for (let i = startIdx; i < endIdx; i++) {
      const b = this.candles[i];
      const x = xAt(i);
      const vh = (b.volume / maxVol) * volH;
      const bw = Math.max(1.5, barW * 0.58);
      ctx.fillStyle = b.close >= b.open ? 'rgba(56,217,173,0.22)' : 'rgba(252,111,134,0.22)';
      ctx.fillRect(x - bw / 2, top + priceH - vh, bw, vh);
    }

    // 3. Price-pane Zones (behind candles)
    const revealedLimit = this.visibleCount - 1;
    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) > revealedLimit) continue;
        if (ann.type === 'zone' && (!ann.pane || ann.pane === 'price')) {
          const x1 = Math.max(left, xAt(Math.max(startIdx, ann.fromIdx ?? startIdx)) - barW * 0.4);
          const x2 = Math.min(left + pw, xAt(Math.min(endIdx - 1, ann.toIdx ?? endIdx - 1)) + barW * 0.4);
          if (x2 <= x1) continue;
          const y1 = yPrice(Math.max(ann.fromVal, ann.toVal));
          const y2 = yPrice(Math.min(ann.fromVal, ann.toVal));
          ctx.fillStyle = ann.color || 'rgba(60,225,189,0.14)';
          ctx.fillRect(x1, y1, x2 - x1, Math.max(2, y2 - y1));
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x1, y1, x2 - x1, Math.max(2, y2 - y1));
          if (ann.label) {
            ctx.fillStyle = '#cfe5f5';
            ctx.font = 'bold 10px "DM Sans", Arial, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(ann.label, x1 + 6, y1 + 12);
          }
        }
      }
    }

    // 4. Bollinger Bands Fill + Lines
    if (this.enabledIndicators.has('BB') && this.indicators.BB) {
      const { upper, middle, lower } = this.indicators.BB;
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i++) {
        if (upper[i] == null) continue;
        const x = xAt(i), y = yPrice(upper[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      for (let i = endIdx - 1; i >= startIdx; i--) {
        if (lower[i] == null) continue;
        ctx.lineTo(xAt(i), yPrice(lower[i]));
      }
      if (started) {
        ctx.closePath();
        ctx.fillStyle = 'rgba(139,169,255,0.08)';
        ctx.fill();
      }
      ctx.restore();
      this._drawSeries(upper, startIdx, endIdx, xAt, yPrice, '#8ba9ff', 1.1);
      this._drawSeries(middle, startIdx, endIdx, xAt, yPrice, '#62c8f7', 1.1, [3, 3]);
      this._drawSeries(lower, startIdx, endIdx, xAt, yPrice, '#8ba9ff', 1.1);
    }

    // 5. Moving Averages & VWAP
    const lineStyles = [
      ['EMA9', '#3ce1bd', 1.5],
      ['EMA21', '#f6c77c', 1.5],
      ['EMA50', '#8ba9ff', 1.5],
      ['EMA200', '#d69eff', 1.8],
      ['SMA20', '#62c8f7', 1.3],
      ['SMA50', '#f29e6d', 1.4],
      ['VWAP', '#ffd166', 1.7],
    ];
    for (const [key, col, lw] of lineStyles) {
      if (this.enabledIndicators.has(key) && this.indicators[key]) {
        this._drawSeries(this.indicators[key], startIdx, endIdx, xAt, yPrice, col, lw);
      }
    }

    // 6. Candlesticks
    for (let i = startIdx; i < endIdx; i++) {
      const b = this.candles[i];
      const x = xAt(i);
      const green = b.close >= b.open;
      const col = green ? '#38d9ad' : '#fc6f86';
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = Math.max(1, Math.min(2, barW * 0.16));
      ctx.beginPath();
      ctx.moveTo(x, yPrice(b.high));
      ctx.lineTo(x, yPrice(b.low));
      ctx.stroke();

      const bodyTop = yPrice(Math.max(b.open, b.close));
      const bodyBot = yPrice(Math.min(b.open, b.close));
      const bw = Math.max(2, barW * 0.62);
      ctx.fillRect(x - bw / 2, bodyTop, bw, Math.max(1.5, bodyBot - bodyTop));
    }

    // 7. Foreground Annotations (hline, trendline, candle_highlight, marker)
    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) > revealedLimit) continue;
        if (ann.type === 'hline') {
          const yy = yPrice(ann.price);
          if (yy >= top && yy <= top + priceH) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = ann.color || '#f6c77c';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(left, yy);
            ctx.lineTo(left + pw, yy);
            ctx.stroke();
            ctx.restore();
            if (ann.label) {
              this._drawPill(ctx, left + 8, yy - 15, ann.label, ann.color || '#f6c77c');
            }
          }
        } else if (ann.type === 'trendline') {
          const x1 = xAt(ann.x1), y1 = yPrice(ann.y1);
          const x2 = xAt(ann.x2), y2 = yPrice(ann.y2);
          ctx.save();
          ctx.strokeStyle = ann.color || '#3ce1bd';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
          if (ann.label) {
            this._drawPill(ctx, Math.min(left + pw - 95, Math.max(left, (x1 + x2) / 2 - 20)), (y1 + y2) / 2 - 16, ann.label, ann.color || '#3ce1bd');
          }
        } else if (ann.type === 'candle_highlight' && ann.index >= startIdx && ann.index < endIdx) {
          const b = this.candles[ann.index];
          const cx = xAt(ann.index);
          const bw = Math.max(8, barW * 0.9);
          const yt = yPrice(b.high) - 5;
          const yb = yPrice(b.low) + 5;
          ctx.save();
          ctx.strokeStyle = ann.color || '#f6c77c';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - bw / 2, yt, bw, Math.max(10, yb - yt));
          ctx.restore();
          if (ann.label) {
            this._drawPill(ctx, Math.min(left + pw - 110, Math.max(left + 4, cx - 35)), Math.max(top + 4, yt - 18), ann.label, ann.color || '#f6c77c');
          }
        } else if (ann.type === 'marker' && ann.index >= startIdx && ann.index < endIdx) {
          const mx = xAt(ann.index);
          const my = yPrice(ann.price);
          const above = ann.position !== 'below';
          const col = ann.color || '#3ce1bd';
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(mx, my + (above ? -7 : 7), 3.5, 0, Math.PI * 2);
          ctx.fill();
          if (ann.text) {
            this._drawPill(ctx, Math.min(left + pw - 110, Math.max(left + 4, mx - 36)), above ? Math.max(top + 2, my - 28) : Math.min(top + priceH - 18, my + 14), ann.text, col);
          }
        }
      }
    }

    // 8. Sub-panes (RSI / MACD)
    let subTop = top + priceH + subGap;
    if (showRSI) {
      this._drawRSIPane(ctx, left, subTop, pw, subH, startIdx, endIdx, xAt, revealedLimit);
      subTop += subH + subGap;
    }
    if (showMACD) {
      this._drawMACDPane(ctx, left, subTop, pw, subH, startIdx, endIdx, xAt);
    }

    // 9. Time Axis
    ctx.fillStyle = '#74879d';
    ctx.font = '10px "Space Grotesk", Arial, sans-serif';
    const ticks = Math.min(5, slice.length);
    for (let t = 0; t < ticks; t++) {
      const idx = startIdx + Math.floor((t * (slice.length - 1)) / Math.max(1, ticks - 1));
      ctx.textAlign = t === 0 ? 'left' : t === ticks - 1 ? 'right' : 'center';
      ctx.fillText(this._fmtTime(this.candles[idx].time), xAt(idx), h - 6);
    }

    // 10. Watermark Label
    ctx.fillStyle = 'rgba(234,240,247,0.45)';
    ctx.font = 'bold 9px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SIMULATED MARKET DATA — EDUCATIONAL PURPOSE ONLY', left + 6, top + 12);

    // 11. Crosshair
    if (this.hoverIdx != null && this.hoverIdx >= startIdx && this.hoverIdx < endIdx) {
      const hx = xAt(this.hoverIdx);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(234,240,247,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, top);
      ctx.lineTo(hx, h - bottom);
      if (this.hoverY != null && this.hoverY >= top && this.hoverY <= top + priceH) {
        ctx.moveTo(left, this.hoverY);
        ctx.lineTo(left + pw, this.hoverY);
        const hoverPrice = hi - ((this.hoverY - top) / priceH) * span;
        ctx.restore();
        ctx.fillStyle = '#253752';
        ctx.fillRect(left + pw + 2, this.hoverY - 9, right - 4, 18);
        ctx.fillStyle = '#eaf0f7';
        ctx.font = 'bold 10px "Space Grotesk", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(hoverPrice.toFixed(2), left + pw + 6, this.hoverY + 3);
      } else {
        ctx.restore();
      }
    }
  }

  _drawSeries(arr, startIdx, endIdx, xAt, yFn, color, lineWidth = 1.4, dash = null) {
    const ctx = this.ctx;
    ctx.save();
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    let started = false;
    for (let i = startIdx; i < endIdx; i++) {
      const v = arr[i];
      if (v == null) continue;
      const x = xAt(i), y = yFn(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawPill(ctx, x, y, text, color) {
    ctx.save();
    ctx.font = 'bold 10px "DM Sans", Arial, sans-serif';
    const padX = 6;
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = '#0e1726e8';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, tw + padX * 2, 16);
    ctx.strokeRect(x, y, tw + padX * 2, 16);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(text, x + padX, y + 11.5);
    ctx.restore();
  }

  _drawRSIPane(ctx, left, top, pw, h, startIdx, endIdx, xAt, revealedLimit) {
    ctx.save();
    ctx.fillStyle = '#0c1320';
    ctx.fillRect(left, top, pw, h);
    ctx.strokeStyle = '#223047';
    ctx.strokeRect(left, top, pw, h);
    const yRsi = (v) => top + ((100 - v) / 100) * h;

    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) <= revealedLimit && ann.type === 'zone' && ann.pane === 'rsi') {
          const y1 = yRsi(ann.toVal), y2 = yRsi(ann.fromVal);
          ctx.fillStyle = ann.color || 'rgba(252,111,134,0.14)';
          ctx.fillRect(left, y1, pw, y2 - y1);
        }
      }
    }

    for (const lvl of [70, 50, 30]) {
      const yy = yRsi(lvl);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = lvl === 50 ? '#243248' : 'rgba(234,240,247,0.2)';
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(left + pw, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#7e90a6';
      ctx.font = '9px "Space Grotesk", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(lvl), left + pw + 6, yy + 3);
    }

    if (this.indicators.RSI) {
      this._drawSeries(this.indicators.RSI, startIdx, endIdx, xAt, yRsi, '#8ba9ff', 1.5);
    }
    ctx.fillStyle = '#8ba9ff';
    ctx.font = 'bold 9px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RSI(14)', left + 6, top + 11);
    ctx.restore();
  }

  _drawMACDPane(ctx, left, top, pw, h, startIdx, endIdx, xAt) {
    ctx.save();
    ctx.fillStyle = '#0c1320';
    ctx.fillRect(left, top, pw, h);
    ctx.strokeStyle = '#223047';
    ctx.strokeRect(left, top, pw, h);
    const M = this.indicators.MACD;
    if (M) {
      let maxAbs = 0.5;
      for (let i = startIdx; i < endIdx; i++) {
        for (const v of [M.macd[i], M.signal[i], M.hist[i]]) {
          if (v != null && Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
        }
      }
      maxAbs *= 1.15;
      const yM = (v) => top + ((maxAbs - v) / (2 * maxAbs)) * h;
      const yZero = yM(0);
      ctx.strokeStyle = '#243248';
      ctx.beginPath();
      ctx.moveTo(left, yZero);
      ctx.lineTo(left + pw, yZero);
      ctx.stroke();

      const bw = Math.max(1.5, (pw / Math.max(1, endIdx - startIdx)) * 0.55);
      for (let i = startIdx; i < endIdx; i++) {
        const hv = M.hist[i];
        if (hv == null) continue;
        const x = xAt(i);
        const yy = yM(hv);
        ctx.fillStyle = hv >= 0 ? 'rgba(56,217,173,0.45)' : 'rgba(252,111,134,0.45)';
        ctx.fillRect(x - bw / 2, Math.min(yy, yZero), bw, Math.max(1, Math.abs(yy - yZero)));
      }
      this._drawSeries(M.macd, startIdx, endIdx, xAt, yM, '#3ce1bd', 1.4);
      this._drawSeries(M.signal, startIdx, endIdx, xAt, yM, '#f6c77c', 1.3);
    }
    ctx.fillStyle = '#3ce1bd';
    ctx.font = 'bold 9px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MACD(12,26,9)', left + 6, top + 11);
    ctx.restore();
  }
};
