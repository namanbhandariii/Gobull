/* GoBull Market Academy — TradingView-Grade Interactive HTML5 Canvas Candlestick & Indicator Chart Engine */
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
    this.zoomBars = 52;
    this.scrollOffset = 0;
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
      this.zoomBars = Math.max(16, Math.min(Math.max(20, this.visibleCount), this.zoomBars + delta));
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
        const pxPerBar = Math.max(4, this._layout.plotBarsW / Math.max(1, this._layout.viewLen));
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
    c.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointerleave', this._onLeave);

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.scheduleDraw());
      this._ro.observe(c.parentElement || c);
    }
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    const c = this.canvas;
    c.removeEventListener('wheel', this._onWheel);
    c.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    c.removeEventListener('pointerleave', this._onLeave);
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
    this.zoomBars = 52;
    this.scrollOffset = 0;
    this.scheduleDraw();
  }

  _clampScroll() {
    const maxScroll = Math.max(0, this.visibleCount - Math.min(this.visibleCount, this.zoomBars));
    this.scrollOffset = Math.max(0, Math.min(maxScroll, this.scrollOffset));
  }

  _updateHoverFromX(x) {
    if (!this._layout) return;
    const { left, plotBarsW, startIdx, viewLen } = this._layout;
    if (x < left || x > left + plotBarsW || viewLen <= 0) {
      this.hoverIdx = null;
      if (this.onHover) this.onHover(null, null, null);
      return;
    }
    const rel = Math.floor(((x - left) / plotBarsW) * viewLen);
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

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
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

    // TradingView-grade deep slate background
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);

    if (!this.candles.length || this.visibleCount <= 0) return;

    const showRSI = this.enabledIndicators.has('RSI');
    const showMACD = this.enabledIndicators.has('MACD');
    const subCount = (showRSI ? 1 : 0) + (showMACD ? 1 : 0);

    const left = 10;
    const right = 74;
    const top = 12;
    const bottom = 26;
    const pw = w - left - right;
    const rightMarginPx = this.scrollOffset === 0 ? Math.min(54, Math.max(24, pw * 0.06)) : 0;
    const plotBarsW = pw - rightMarginPx;
    const totalPlotH = h - top - bottom;
    const subGap = 6;
    const subH = subCount ? Math.min(92, Math.floor(totalPlotH * (subCount === 2 ? 0.2 : 0.24))) : 0;
    const priceH = totalPlotH - subCount * (subH + subGap);

    const endIdx = Math.max(1, this.visibleCount - this.scrollOffset);
    const viewLen = Math.min(endIdx, Math.max(16, this.zoomBars));
    const startIdx = Math.max(0, endIdx - viewLen);
    const slice = this.candles.slice(startIdx, endIdx);
    this._layout = { left, pw, plotBarsW, startIdx, endIdx, viewLen, top, priceH, w, h };

    // Price range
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
    const pad = Math.max((hi - lo) * 0.1, 1);
    lo -= pad;
    hi += pad;
    const span = hi - lo || 1;
    const yPrice = (v) => top + ((hi - v) / span) * priceH;
    const barW = plotBarsW / viewLen;
    const xAt = (globalIdx) => left + ((globalIdx - startIdx) + 0.5) * barW;

    // 1. Subtle Gridlines & Right Price Axis Separator
    ctx.font = '10.5px "Space Grotesk", Arial, sans-serif';
    const hSteps = 6;
    for (let i = 0; i <= hSteps; i++) {
      const yy = Math.round(top + (priceH * i) / hSteps) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(left + pw, yy);
      ctx.stroke();

      ctx.fillStyle = '#7b8ba1';
      ctx.textAlign = 'left';
      ctx.fillText((hi - (span * i) / hSteps).toFixed(2), left + pw + 8, yy + 3.5);
    }

    // Vertical time gridlines
    const ticks = Math.min(6, slice.length);
    for (let t = 0; t < ticks; t++) {
      const idx = startIdx + Math.floor((t * (slice.length - 1)) / Math.max(1, ticks - 1));
      const xx = Math.round(xAt(idx)) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath();
      ctx.moveTo(xx, top);
      ctx.lineTo(xx, h - bottom);
      ctx.stroke();
    }

    // Axis borders
    ctx.strokeStyle = '#1b2538';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left + pw + 0.5, top);
    ctx.lineTo(left + pw + 0.5, h - bottom);
    ctx.moveTo(left, h - bottom + 0.5);
    ctx.lineTo(left + pw, h - bottom + 0.5);
    ctx.stroke();

    // 2. Volume Histogram
    const volH = priceH * 0.16;
    for (let i = startIdx; i < endIdx; i++) {
      const b = this.candles[i];
      const x = xAt(i);
      const vh = (b.volume / maxVol) * volH;
      const bw = Math.max(2, barW * 0.62);
      ctx.fillStyle = b.close >= b.open ? 'rgba(38,166,154,0.28)' : 'rgba(239,83,80,0.28)';
      ctx.fillRect(x - bw / 2, top + priceH - vh, bw, vh);
    }

    // 3. Price-pane Zones (behind candles)
    const revealedLimit = this.visibleCount - 1;
    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) > revealedLimit) continue;
        if (ann.type === 'zone' && (!ann.pane || ann.pane === 'price')) {
          const x1 = Math.max(left, xAt(Math.max(startIdx, ann.fromIdx ?? startIdx)) - barW * 0.42);
          const x2 = Math.min(left + pw, xAt(Math.min(endIdx - 1, ann.toIdx ?? endIdx - 1)) + barW * 0.42);
          if (x2 <= x1) continue;
          const y1 = yPrice(Math.max(ann.fromVal, ann.toVal));
          const y2 = yPrice(Math.min(ann.fromVal, ann.toVal));
          ctx.fillStyle = ann.color || 'rgba(38,166,154,0.14)';
          ctx.fillRect(x1, y1, x2 - x1, Math.max(2, y2 - y1));
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x1, y1, x2 - x1, Math.max(2, y2 - y1));
          if (ann.label) {
            ctx.fillStyle = '#dce8f5';
            ctx.font = 'bold 10px "DM Sans", Arial, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(ann.label, x1 + 6, y1 + 12);
          }
        }
      }
    }

    // 4. Bollinger Bands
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
        ctx.fillStyle = 'rgba(41,98,255,0.08)';
        ctx.fill();
      }
      ctx.restore();
      this._drawSeries(upper, startIdx, endIdx, xAt, yPrice, '#5b8cff', 1.2);
      this._drawSeries(middle, startIdx, endIdx, xAt, yPrice, '#ff9800', 1.1, [3, 3]);
      this._drawSeries(lower, startIdx, endIdx, xAt, yPrice, '#5b8cff', 1.2);
    }

    // 5. Moving Averages & VWAP
    const lineStyles = [
      ['EMA9', '#26d7aa', 1.6],
      ['EMA21', '#f6c77c', 1.6],
      ['EMA50', '#5b8cff', 1.6],
      ['EMA200', '#d69eff', 1.9],
      ['SMA20', '#4fc3f7', 1.4],
      ['SMA50', '#ff8a65', 1.4],
      ['VWAP', '#ffd54f', 1.7],
    ];
    for (const [key, col, lw] of lineStyles) {
      if (this.enabledIndicators.has(key) && this.indicators[key]) {
        this._drawSeries(this.indicators[key], startIdx, endIdx, xAt, yPrice, col, lw);
      }
    }

    // 6. TradingView-Crisp Japanese Candlesticks
    for (let i = startIdx; i < endIdx; i++) {
      const b = this.candles[i];
      const cx = Math.round(xAt(i)) + 0.5;
      const green = b.close >= b.open;
      const col = green ? '#089981' : '#f23645';
      const brightCol = green ? '#26d7aa' : '#f7525f';
      ctx.strokeStyle = brightCol;
      ctx.fillStyle = col;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, yPrice(b.high));
      ctx.lineTo(cx, yPrice(b.low));
      ctx.stroke();

      const bodyTop = yPrice(Math.max(b.open, b.close));
      const bodyBot = yPrice(Math.min(b.open, b.close));
      const bw = Math.max(2.5, Math.floor(barW * 0.66));
      const bh = Math.max(1.5, bodyBot - bodyTop);
      ctx.fillStyle = brightCol;
      ctx.fillRect(Math.round(xAt(i) - bw / 2), bodyTop, bw, bh);
    }

    // 7. Current Revealed Price Line + Right-Axis Badge (TradingView signature)
    const lastBar = this.candles[this.visibleCount - 1];
    if (lastBar) {
      const ly = Math.round(yPrice(lastBar.close)) + 0.5;
      const lCol = lastBar.close >= lastBar.open ? '#089981' : '#f23645';
      if (ly >= top && ly <= top + priceH) {
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = lCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, ly);
        ctx.lineTo(left + pw, ly);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = lCol;
        this._roundRect(ctx, left + pw + 2, ly - 10, right - 6, 20, 4);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10.5px "Space Grotesk", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(lastBar.close.toFixed(2), left + pw + 8, ly + 3.5);
      }
    }

    // 8. Foreground Annotations
    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) > revealedLimit) continue;
        if (ann.type === 'hline') {
          const yy = Math.round(yPrice(ann.price)) + 0.5;
          if (yy >= top && yy <= top + priceH) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = ann.color || '#f6c77c';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(left, yy);
            ctx.lineTo(left + pw, yy);
            ctx.stroke();
            ctx.restore();
            if (ann.label) this._drawPill(ctx, left + 8, yy - 18, ann.label, ann.color || '#f6c77c');
          }
        } else if (ann.type === 'trendline') {
          const x1 = xAt(ann.x1), y1 = yPrice(ann.y1);
          const x2 = xAt(ann.x2), y2 = yPrice(ann.y2);
          ctx.save();
          ctx.strokeStyle = ann.color || '#26d7aa';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
          if (ann.label) {
            this._drawPill(ctx, Math.min(left + pw - 105, Math.max(left, (x1 + x2) / 2 - 22)), (y1 + y2) / 2 - 18, ann.label, ann.color || '#26d7aa');
          }
        } else if (ann.type === 'candle_highlight' && ann.index >= startIdx && ann.index < endIdx) {
          const b = this.candles[ann.index];
          const cx = xAt(ann.index);
          const bw = Math.max(10, barW * 0.95);
          const yt = yPrice(b.high) - 6;
          const yb = yPrice(b.low) + 6;
          ctx.save();
          ctx.strokeStyle = ann.color || '#f6c77c';
          ctx.lineWidth = 1.7;
          this._roundRect(ctx, cx - bw / 2, yt, bw, Math.max(12, yb - yt), 4);
          ctx.stroke();
          ctx.restore();
          if (ann.label) {
            this._drawPill(ctx, Math.min(left + pw - 115, Math.max(left + 4, cx - 35)), Math.max(top + 22, yt - 20), ann.label, ann.color || '#f6c77c');
          }
        } else if (ann.type === 'marker' && ann.index >= startIdx && ann.index < endIdx) {
          const mx = xAt(ann.index);
          const my = yPrice(ann.price);
          const above = ann.position !== 'below';
          const col = ann.color || '#26d7aa';
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(mx, my + (above ? -7 : 7), 4, 0, Math.PI * 2);
          ctx.fill();
          if (ann.text) {
            this._drawPill(ctx, Math.min(left + pw - 115, Math.max(left + 4, mx - 38)), above ? Math.max(top + 20, my - 30) : Math.min(top + priceH - 20, my + 14), ann.text, col);
          }
        }
      }
    }

    // 9. Sub-panes
    let subTop = top + priceH + subGap;
    if (showRSI) {
      this._drawRSIPane(ctx, left, subTop, pw, right, subH, startIdx, endIdx, xAt, revealedLimit);
      subTop += subH + subGap;
    }
    if (showMACD) {
      this._drawMACDPane(ctx, left, subTop, pw, right, subH, startIdx, endIdx, xAt);
    }

    // 10. Time Axis Labels
    ctx.fillStyle = '#7b8ba1';
    ctx.font = '10px "Space Grotesk", Arial, sans-serif';
    for (let t = 0; t < ticks; t++) {
      const idx = startIdx + Math.floor((t * (slice.length - 1)) / Math.max(1, ticks - 1));
      ctx.textAlign = t === 0 ? 'left' : t === ticks - 1 ? 'right' : 'center';
      ctx.fillText(this._fmtTime(this.candles[idx].time), xAt(idx), h - 8);
    }

    // 11. Subtle Watermark
    ctx.fillStyle = 'rgba(220,232,245,0.22)';
    ctx.font = '700 10px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SIMULATED MARKET DATA — EDUCATIONAL PURPOSE ONLY', left + 8, top + 14);

    // 12. Crosshair + Axis Tags
    if (this.hoverIdx != null && this.hoverIdx >= startIdx && this.hoverIdx < endIdx) {
      const hx = Math.round(xAt(this.hoverIdx)) + 0.5;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(160,180,206,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, top);
      ctx.lineTo(hx, h - bottom);
      if (this.hoverY != null && this.hoverY >= top && this.hoverY <= top + priceH) {
        const hy = Math.round(this.hoverY) + 0.5;
        ctx.moveTo(left, hy);
        ctx.lineTo(left + pw, hy);
      }
      ctx.stroke();
      ctx.restore();

      if (this.hoverY != null && this.hoverY >= top && this.hoverY <= top + priceH) {
        const hoverPrice = hi - ((this.hoverY - top) / priceH) * span;
        ctx.fillStyle = '#24324a';
        this._roundRect(ctx, left + pw + 2, this.hoverY - 10, right - 6, 20, 4);
        ctx.fill();
        ctx.fillStyle = '#eaf0f7';
        ctx.font = 'bold 10.5px "Space Grotesk", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(hoverPrice.toFixed(2), left + pw + 8, this.hoverY + 3.5);
      }

      // Crosshair time pill
      const tLabel = this._fmtTime(this.candles[this.hoverIdx].time);
      ctx.font = 'bold 10px "Space Grotesk", Arial, sans-serif';
      const tw = ctx.measureText(tLabel).width + 14;
      const tx = Math.max(left, Math.min(left + pw - tw, hx - tw / 2));
      ctx.fillStyle = '#24324a';
      this._roundRect(ctx, tx, h - bottom + 3, tw, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#eaf0f7';
      ctx.textAlign = 'center';
      ctx.fillText(tLabel, tx + tw / 2, h - 9);
    }
  }

  _drawSeries(arr, startIdx, endIdx, xAt, yFn, color, lineWidth = 1.5, dash = null) {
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
    const padX = 7;
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = '#0e1726ee';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    this._roundRect(ctx, x, y, tw + padX * 2, 17, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(text, x + padX, y + 12);
    ctx.restore();
  }

  _drawRSIPane(ctx, left, top, pw, right, h, startIdx, endIdx, xAt, revealedLimit) {
    ctx.save();
    ctx.fillStyle = '#0a0f1a';
    ctx.fillRect(left, top, pw, h);
    ctx.strokeStyle = '#1b2538';
    ctx.strokeRect(left, top, pw, h);
    const yRsi = (v) => top + ((100 - v) / 100) * h;

    if (this.showAnnotations) {
      for (const ann of this.annotations) {
        if ((ann.revealAt ?? 0) <= revealedLimit && ann.type === 'zone' && ann.pane === 'rsi') {
          const y1 = yRsi(ann.toVal), y2 = yRsi(ann.fromVal);
          ctx.fillStyle = ann.color || 'rgba(242,54,69,0.14)';
          ctx.fillRect(left, y1, pw, y2 - y1);
        }
      }
    }

    for (const lvl of [70, 50, 30]) {
      const yy = Math.round(yRsi(lvl)) + 0.5;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = lvl === 50 ? '#1f2b3f' : 'rgba(234,240,247,0.18)';
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(left + pw, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#7b8ba1';
      ctx.font = '9.5px "Space Grotesk", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(lvl), left + pw + 8, yy + 3);
    }

    if (this.indicators.RSI) {
      this._drawSeries(this.indicators.RSI, startIdx, endIdx, xAt, yRsi, '#8ba9ff', 1.6);
    }
    const lastRsi = this.indicators.RSI?.[this.visibleCount - 1];
    ctx.fillStyle = '#8ba9ff';
    ctx.font = 'bold 10px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`RSI (14)  ${lastRsi != null ? lastRsi.toFixed(2) : 'Warming up'}`, left + 8, top + 13);
    ctx.restore();
  }

  _drawMACDPane(ctx, left, top, pw, right, h, startIdx, endIdx, xAt) {
    ctx.save();
    ctx.fillStyle = '#0a0f1a';
    ctx.fillRect(left, top, pw, h);
    ctx.strokeStyle = '#1b2538';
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
      const yZero = Math.round(yM(0)) + 0.5;
      ctx.strokeStyle = '#1f2b3f';
      ctx.beginPath();
      ctx.moveTo(left, yZero);
      ctx.lineTo(left + pw, yZero);
      ctx.stroke();

      const bw = Math.max(2, (pw / Math.max(1, endIdx - startIdx)) * 0.55);
      for (let i = startIdx; i < endIdx; i++) {
        const hv = M.hist[i];
        if (hv == null) continue;
        const x = xAt(i);
        const yy = yM(hv);
        ctx.fillStyle = hv >= 0 ? 'rgba(38,166,154,0.5)' : 'rgba(239,83,80,0.5)';
        ctx.fillRect(x - bw / 2, Math.min(yy, yZero), bw, Math.max(1, Math.abs(yy - yZero)));
      }
      this._drawSeries(M.macd, startIdx, endIdx, xAt, yM, '#26d7aa', 1.5);
      this._drawSeries(M.signal, startIdx, endIdx, xAt, yM, '#f6c77c', 1.4);
    }
    const lastMacd = M?.macd?.[this.visibleCount - 1];
    ctx.fillStyle = '#26d7aa';
    ctx.font = 'bold 10px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`MACD (12, 26, 9)  ${lastMacd != null ? lastMacd.toFixed(2) : 'Warming up'}`, left + 8, top + 13);
    ctx.restore();
  }
};
