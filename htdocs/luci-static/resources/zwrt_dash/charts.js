'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';

/*
 * ZWRT Dashboard v2.0 — Synchronized 5-Min Multi-Lane Charts, Sparklines & Spectrum Bars
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

var uidSeq = 0;

function nextId(prefix) {
	uidSeq++;
	return prefix + '_' + uidSeq;
}

function niceCeiling(maxVal, unit) {
	var minFloor = unit === 'bytes' ? 1024 : 1250; // 1 KB/s or 10 Kbps
	var raw = Math.max(minFloor, Number(maxVal || 0) * 1.18);
	var display = unit === 'bytes' ? raw : raw * 8;
	var exp = Math.pow(10, Math.floor(Math.log10(Math.max(1, display))));
	var norm = display / exp;
	var nice = norm <= 1 ? 1 : (norm <= 1.5 ? 1.5 : (norm <= 2 ? 2 : (norm <= 2.5 ? 2.5 : (norm <= 5 ? 5 : 10))));
	var ceilDisplay = nice * exp;
	return unit === 'bytes' ? ceilDisplay : (ceilDisplay / 8);
}

function dampCeiling(prevCeil, targetCeil) {
	var prev = Number(prevCeil || 0);
	var target = Number(targetCeil || 0);
	if (!isFinite(target) || target <= 0) return (isFinite(prev) && prev > 0) ? prev : 0;
	if (!isFinite(prev) || prev <= 0 || target >= prev) return target;
	if ((prev - target) / prev <= 0.04) return target;
	return prev + (target - prev) * 0.25;
}

function buildSmoothPath(vals, w, h, maxV, padTop, padBot) {
	var pt = padTop == null ? 6 : padTop;
	var pb = padBot == null ? 4 : padBot;
	var n = vals.length;
	if (!n) return { line: '', area: '', pts: [] };
	var usableH = Math.max(4, h - pt - pb);
	var denom = Math.max(1e-6, maxV);
	var pts = [];
	if (n === 1) {
		var y0 = pt + usableH - (Math.max(0, vals[0]) / denom) * usableH;
		pts.push([ 0, y0 ], [ w, y0 ]);
	} else {
		var step = w / (n - 1);
		for (var i = 0; i < n; i++) {
			var x = i * step;
			var y = pt + usableH - (Math.min(denom, Math.max(0, vals[i])) / denom) * usableH;
			pts.push([ x, y ]);
		}
	}
	var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
	for (var j = 1; j < pts.length; j++) {
		var p0 = pts[j - 1];
		var p1 = pts[j];
		var cx = ((p0[0] + p1[0]) / 2).toFixed(1);
		d += ' C' + cx + ',' + p0[1].toFixed(1) + ' ' + cx + ',' + p1[1].toFixed(1) + ' ' + p1[0].toFixed(1) + ',' + p1[1].toFixed(1);
	}
	var last = pts[pts.length - 1];
	var area = d + ' L' + last[0].toFixed(1) + ',' + h + ' L' + pts[0][0].toFixed(1) + ',' + h + ' Z';
	return { line: d, area: area, pts: pts };
}

function renderKpiSparkline(vals, colorVar, fixedMax) {
	var w = 180, h = 28;
	var arr = (vals && vals.length) ? vals : [ 0, 0 ];
	var maxV = fixedMax != null ? fixedMax : Math.max(1, Math.max.apply(null, arr) * 1.25);
	var path = buildSmoothPath(arr, w, h, maxV, 4, 2);
	var gid = nextId('zdKpi');
	return '' +
		'<svg class="zd-kpi-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
		'<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
		'<stop offset="0%" stop-color="' + colorVar + '" stop-opacity="0.34"/>' +
		'<stop offset="100%" stop-color="' + colorVar + '" stop-opacity="0.02"/>' +
		'</linearGradient></defs>' +
		(path.area ? '<path d="' + path.area + '" fill="url(#' + gid + ')"/>' : '') +
		(path.line ? '<path d="' + path.line + '" fill="none" stroke="' + colorVar + '" stroke-width="1.65" stroke-linecap="round"/>' : '') +
		'</svg>';
}

function renderMiniRateSparkline(rxVals, txVals, unit, accentColor) {
	var w = 220, h = 44;
	var rx = (rxVals && rxVals.length) ? rxVals : [ 0, 0 ];
	var tx = (txVals && txVals.length) ? txVals : [];
	var all = rx.concat(tx);
	var maxV = niceCeiling(Math.max.apply(null, all.length ? all : [ 0 ]), unit);
	var pRx = buildSmoothPath(rx, w, h, maxV, 6, 3);
	var pTx = tx.length ? buildSmoothPath(tx, w, h, maxV, 6, 3) : null;
	var gid = nextId('zdMini');
	var stroke = accentColor || 'var(--zd-dl)';
	var lastRx = pRx.pts.length ? pRx.pts[pRx.pts.length - 1] : null;
	return '' +
		'<div class="zd-mini-chart-wrap">' +
		'<span class="zd-mini-ceil">' + zfmt.escHtml(zfmt.fmtRate(maxV, unit)) + '</span>' +
		'<svg class="zd-mini-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
		'<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
		'<stop offset="0%" stop-color="' + stroke + '" stop-opacity="0.28"/>' +
		'<stop offset="100%" stop-color="' + stroke + '" stop-opacity="0.01"/>' +
		'</linearGradient></defs>' +
		'<line x1="0" y1="' + (h - 2) + '" x2="' + w + '" y2="' + (h - 2) + '" stroke="var(--zd-border)" stroke-width="1"/>' +
		(pRx.area ? '<path d="' + pRx.area + '" fill="url(#' + gid + ')"/>' : '') +
		(pTx && pTx.line ? '<path d="' + pTx.line + '" fill="none" stroke="var(--zd-ul)" stroke-width="1.35" stroke-opacity="0.75"/>' : '') +
		(pRx.line ? '<path d="' + pRx.line + '" fill="none" stroke="' + stroke + '" stroke-width="1.8" stroke-linecap="round"/>' : '') +
		(lastRx ? '<circle cx="' + lastRx[0].toFixed(1) + '" cy="' + lastRx[1].toFixed(1) + '" r="2.8" fill="' + stroke + '"/>' : '') +
		'</svg></div>';
}

function renderSignalSparkline(sigVals) {
	var w = 200, h = 54;
	var arr = (sigVals && sigVals.length) ? sigVals : [];
	if (!arr.length)
		return '<div class="zd-muted-note">暂无信号轨迹样本</div>';
	var minDbm = -95, maxDbm = -30;
	var toY = function(v) {
		var clamped = Math.max(minDbm, Math.min(maxDbm, Number(v)));
		return 6 + ((maxDbm - clamped) / (maxDbm - minDbm)) * (h - 12);
	};
	var pts = [];
	if (arr.length === 1) {
		var y0 = toY(arr[0]);
		pts.push([ 0, y0 ], [ w, y0 ]);
	} else {
		var step = w / (arr.length - 1);
		for (var i = 0; i < arr.length; i++)
			pts.push([ i * step, toY(arr[i]) ]);
	}
	var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
	for (var j = 1; j < pts.length; j++)
		d += ' L' + pts[j][0].toFixed(1) + ',' + pts[j][1].toFixed(1);
	var last = pts[pts.length - 1];
	var warnY = toY(-75).toFixed(1);
	var gid = nextId('zdSig');
	var area = d + ' L' + last[0].toFixed(1) + ',' + h + ' L0,' + h + ' Z';
	var cur = arr[arr.length - 1];
	var stroke = cur < -75 ? 'var(--zd-bad)' : (cur < -68 ? 'var(--zd-warn)' : 'var(--zd-accent)');
	return '' +
		'<svg class="zd-sig-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
		'<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
		'<stop offset="0%" stop-color="' + stroke + '" stop-opacity="0.28"/>' +
		'<stop offset="100%" stop-color="' + stroke + '" stop-opacity="0.02"/>' +
		'</linearGradient></defs>' +
		'<line x1="0" y1="' + warnY + '" x2="' + w + '" y2="' + warnY + '" stroke="var(--zd-warn)" stroke-width="1" stroke-dasharray="3 3" opacity="0.78"/>' +
		'<text x="' + (w - 2) + '" y="' + (Number(warnY) - 3) + '" text-anchor="end" font-size="8.5" fill="var(--zd-warn)" font-family="var(--zd-mono)">-75 dBm</text>' +
		'<path d="' + area + '" fill="url(#' + gid + ')"/>' +
		'<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>' +
		'<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.8" fill="' + stroke + '"/>' +
		'</svg>';
}

function renderSpectrumBar(radio) {
	var range = zfmt.spectrumRange(radio.band_key);
	var span = range.max - range.min;
	var freq = Number(radio.freq_mhz || 0);
	var width = Number(radio.width_mhz || 20);
	var leftPct = 0, widthPct = 0;
	if (freq >= range.min && freq <= range.max) {
		var half = width / 2;
		var lo = Math.max(range.min, freq - half);
		var hi = Math.min(range.max, freq + half);
		leftPct = ((lo - range.min) / span) * 100;
		widthPct = Math.max(4, ((hi - lo) / span) * 100);
	}
	var toneCls = radio.band_key === '5g' ? 'zd-spec-5g' : (radio.band_key === '6g' ? 'zd-spec-6g' : 'zd-spec-2g');
	return '' +
		'<div class="zd-spectrum">' +
		'<div class="zd-spectrum-track">' +
		(widthPct > 0 ? '<div class="zd-spectrum-fill ' + toneCls + '" style="left:' + leftPct.toFixed(1) + '%;width:' + widthPct.toFixed(1) + '%"></div>' : '') +
		'</div>' +
		'<div class="zd-spectrum-scale"><span>' + zfmt.escHtml(range.labelMin) + '</span><span>' + (freq ? (freq + ' MHz') : '--') + '</span><span>' + zfmt.escHtml(range.labelMax) + '</span></div>' +
		'</div>';
}

function renderBarsSvg(rxVals, txVals, w, h, maxV) {
	var n = Math.max(rxVals.length, txVals.length);
	if (!n) return '';
	var slot = w / Math.max(12, n);
	var bw = Math.max(1.5, slot * 0.42);
	var usableH = h - 10;
	var out = '';
	for (var i = 0; i < n; i++) {
		var x = (i * (w / Math.max(1, n)));
		var rh = Math.max(1, (Math.min(maxV, rxVals[i] || 0) / maxV) * usableH);
		var th = Math.max(0, (Math.min(maxV, txVals[i] || 0) / maxV) * usableH);
		out += '<rect x="' + x.toFixed(1) + '" y="' + (h - 2 - rh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + rh.toFixed(1) + '" rx="1" fill="var(--zd-dl)" opacity="0.88"/>';
		if (th > 0.5)
			out += '<rect x="' + (x + bw + 0.6).toFixed(1) + '" y="' + (h - 2 - th).toFixed(1) + '" width="' + (bw * 0.85).toFixed(1) + '" height="' + th.toFixed(1) + '" rx="1" fill="var(--zd-ul)" opacity="0.78"/>';
	}
	return out;
}

function renderThroughputLanes(container, lanes, tsHist, opts) {
	if (!container) return;
	var unit = (opts && opts.unit) || 'bits';
	var style = (opts && opts.chartStyle) || 'area';
	var w = 460, h = 76;
	var laneList = Array.isArray(lanes) ? lanes : [];
	var sig = style + ':' + laneList.map(function(l) { return l.title || ''; }).join('|');

	var existing = container._zdLanesState;
	var ceilByKey = (existing && existing.ceilByKey) ? existing.ceilByKey : {};

	var laneMeta = [];
	for (var i = 0; i < laneList.length; i++) {
		var ln = laneList[i];
		var rx = (ln.rx && ln.rx.length) ? ln.rx : [ 0, 0 ];
		var tx = (ln.tx && ln.tx.length) ? ln.tx : [ 0, 0 ];
		var targetCeil = niceCeiling(Math.max(ln.peakRx || 0, ln.peakTx || 0, ln.curRx || 0, ln.curTx || 0), unit);
		var key = ln.title || ('lane-' + i);
		var maxV = dampCeiling(ceilByKey[key], targetCeil);
		ceilByKey[key] = maxV;
		var pRx = buildSmoothPath(rx, w, h, maxV, 8, 4);
		var pTx = buildSmoothPath(tx, w, h, maxV, 8, 4);
		laneMeta.push({
			label: ln.title,
			curRx: ln.curRx,
			curTx: ln.curTx,
			peakRx: ln.peakRx,
			peakTx: ln.peakTx,
			rx: rx,
			tx: tx,
			maxV: maxV,
			pRx: pRx,
			pTx: pTx
		});
	}

	var totalSpanSec = tsHist && tsHist.length >= 2
		? Math.max(15, Math.round((tsHist[tsHist.length - 1] - tsHist[0]) / 1000))
		: 300;
	var fmtSpan = function(sec) {
		if (sec >= 60) return '-' + Math.round(sec / 60) + ' 分钟';
		return '-' + Math.round(sec) + ' 秒';
	};
	var axisLabels = [ fmtSpan(totalSpanSec), fmtSpan(totalSpanSec * 0.6), fmtSpan(totalSpanSec * 0.3), '现在' ];

	// Fast imperative path: preserve SVG & DOM identity, patch attributes & live hover crosshair
	if (existing && existing.sig === sig && existing.laneEls.length === laneMeta.length) {
		existing.laneMeta = laneMeta;
		existing.tsHist = tsHist;
		existing.unit = unit;
		existing.ceilByKey = ceilByKey;

		for (var u = 0; u < laneMeta.length; u++) {
			var metaU = laneMeta[u];
			var els = existing.laneEls[u];
			if (!els) continue;
			if (els.curRx) els.curRx.textContent = zfmt.fmtRate(metaU.curRx, unit);
			if (els.curTx) els.curTx.textContent = zfmt.fmtRate(metaU.curTx, unit);
			if (els.peak) els.peak.textContent = '峰值 ↓ ' + zfmt.fmtRate(metaU.peakRx, unit) + ' · ↑ ' + zfmt.fmtRate(metaU.peakTx, unit);
			if (els.ceil) els.ceil.textContent = zfmt.fmtRate(metaU.maxV, unit);

			if (style === 'bar') {
				if (els.barsLayer) els.barsLayer.innerHTML = renderBarsSvg(metaU.rx, metaU.tx, w, h, metaU.maxV);
			} else {
				var lRx = metaU.pRx.pts.length ? metaU.pRx.pts[metaU.pRx.pts.length - 1] : null;
				var lTx = metaU.pTx.pts.length ? metaU.pTx.pts[metaU.pTx.pts.length - 1] : null;
				if (els.rxArea) els.rxArea.setAttribute('d', metaU.pRx.area || '');
				if (els.txArea) els.txArea.setAttribute('d', metaU.pTx.area || '');
				if (els.rxLine) els.rxLine.setAttribute('d', metaU.pRx.line || '');
				if (els.txLine) els.txLine.setAttribute('d', metaU.pTx.line || '');
				if (els.rxDot) {
					if (lRx) {
						els.rxDot.setAttribute('cx', lRx[0].toFixed(1));
						els.rxDot.setAttribute('cy', lRx[1].toFixed(1));
						els.rxDot.style.display = '';
					} else {
						els.rxDot.style.display = 'none';
					}
				}
				if (els.txDot) {
					if (lTx) {
						els.txDot.setAttribute('cx', lTx[0].toFixed(1));
						els.txDot.setAttribute('cy', lTx[1].toFixed(1));
						els.txDot.style.display = '';
					} else {
						els.txDot.style.display = 'none';
					}
				}
			}
		}

		for (var ax = 0; ax < existing.axisEls.length && ax < axisLabels.length; ax++)
			existing.axisEls[ax].textContent = axisLabels[ax];

		if (existing.hoverRatio != null && typeof existing.showHover === 'function')
			existing.showHover(existing.hoverRatio, existing.hoverClientX, existing.hoverClientY);
		return;
	}

	var html = '<div class="zd-lanes-wrap">';
	for (var j = 0; j < laneMeta.length; j++) {
		var m = laneMeta[j];
		var gidDl = nextId('zdLaneDl');
		var gidUl = nextId('zdLaneUl');
		var lastRx = m.pRx.pts.length ? m.pRx.pts[m.pRx.pts.length - 1] : null;
		var lastTx = m.pTx.pts.length ? m.pTx.pts[m.pTx.pts.length - 1] : null;

		html += '' +
			'<div class="zd-lane" data-lane-idx="' + j + '">' +
			'<div class="zd-lane-stat">' +
			'<div class="zd-lane-title">' + zfmt.escHtml(m.label) + '</div>' +
			'<div class="zd-lane-cur"><span class="zd-dot-dl"></span><span class="zd-arrow">↓</span> <strong data-role="cur-rx">' + zfmt.escHtml(zfmt.fmtRate(m.curRx, unit)) + '</strong></div>' +
			'<div class="zd-lane-cur zd-lane-cur-ul"><span class="zd-dot-ul"></span><span class="zd-arrow">↑</span> <span data-role="cur-tx">' + zfmt.escHtml(zfmt.fmtRate(m.curTx, unit)) + '</span></div>' +
			'<div class="zd-lane-peak" data-role="peak">峰值 ↓ ' + zfmt.escHtml(zfmt.fmtRate(m.peakRx, unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(m.peakTx, unit)) + '</div>' +
			'</div>' +
			'<div class="zd-lane-plot">' +
			'<span class="zd-lane-ceil">' + zfmt.escHtml(zfmt.fmtRate(m.maxV, unit)) + '</span>' +
			'<svg class="zd-lane-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
			'<defs>' +
			'<linearGradient id="' + gidDl + '" x1="0" y1="0" x2="0" y2="1">' +
			'<stop offset="0%" stop-color="var(--zd-dl)" stop-opacity="0.30"/>' +
			'<stop offset="100%" stop-color="var(--zd-dl)" stop-opacity="0.01"/>' +
			'</linearGradient>' +
			'<linearGradient id="' + gidUl + '" x1="0" y1="0" x2="0" y2="1">' +
			'<stop offset="0%" stop-color="var(--zd-ul)" stop-opacity="0.22"/>' +
			'<stop offset="100%" stop-color="var(--zd-ul)" stop-opacity="0.01"/>' +
			'</linearGradient>' +
			'</defs>' +
			'<line x1="0" y1="' + (h * 0.5).toFixed(1) + '" x2="' + w + '" y2="' + (h * 0.5).toFixed(1) + '" stroke="var(--zd-border)" stroke-dasharray="3 4"/>' +
			'<line x1="0" y1="' + (h - 2) + '" x2="' + w + '" y2="' + (h - 2) + '" stroke="var(--zd-border)"/>' +
			(style === 'bar'
				? ('<g data-role="bars-layer">' + renderBarsSvg(m.rx, m.tx, w, h, m.maxV) + '</g>')
				: (
					'<path data-role="rx-area" d="' + (m.pRx.area || '') + '" fill="url(#' + gidDl + ')"/>' +
					'<path data-role="tx-area" d="' + (m.pTx.area || '') + '" fill="url(#' + gidUl + ')"/>' +
					'<path data-role="tx-line" d="' + (m.pTx.line || '') + '" fill="none" stroke="var(--zd-ul)" stroke-width="1.65" stroke-linecap="round"/>' +
					'<path data-role="rx-line" d="' + (m.pRx.line || '') + '" fill="none" stroke="var(--zd-dl)" stroke-width="2.1" stroke-linecap="round"/>' +
					'<circle data-role="tx-dot" cx="' + (lastTx ? lastTx[0].toFixed(1) : '0') + '" cy="' + (lastTx ? lastTx[1].toFixed(1) : '0') + '" r="2.7" fill="var(--zd-ul)"' + (lastTx ? '' : ' style="display:none"') + '/>' +
					'<circle data-role="rx-dot" cx="' + (lastRx ? lastRx[0].toFixed(1) : '0') + '" cy="' + (lastRx ? lastRx[1].toFixed(1) : '0') + '" r="3.2" fill="var(--zd-dl)"' + (lastRx ? '' : ' style="display:none"') + '/>'
				)) +
			'<line class="zd-xhair-line" x1="0" y1="0" x2="0" y2="' + h + '" style="display:none"/>' +
			'<circle class="zd-xhair-dl" cx="0" cy="0" r="3.8" style="display:none"/>' +
			'<circle class="zd-xhair-ul" cx="0" cy="0" r="3.2" style="display:none"/>' +
			'</svg>' +
			'</div>' +
			'</div>';
	}

	html += '' +
		'<div class="zd-lane-axis">' +
		'<span>' + axisLabels[0] + '</span>' +
		'<span>' + axisLabels[1] + '</span>' +
		'<span>' + axisLabels[2] + '</span>' +
		'<span>' + axisLabels[3] + '</span>' +
		'</div>' +
		'<div class="zd-chart-tip" style="display:none"></div>' +
		'</div>';

	container.innerHTML = html;

	var wrap = container.querySelector('.zd-lanes-wrap');
	var tip = container.querySelector('.zd-chart-tip');
	var laneNodes = container.querySelectorAll('.zd-lane');
	var plots = container.querySelectorAll('.zd-lane-plot');
	var axisEls = container.querySelectorAll('.zd-lane-axis > span');

	var laneEls = [];
	for (var k = 0; k < laneNodes.length; k++) {
		var lnNode = laneNodes[k];
		var plNode = plots[k] || lnNode.querySelector('.zd-lane-plot');
		laneEls.push({
			curRx: lnNode.querySelector('[data-role="cur-rx"]'),
			curTx: lnNode.querySelector('[data-role="cur-tx"]'),
			peak: lnNode.querySelector('[data-role="peak"]'),
			ceil: plNode ? plNode.querySelector('.zd-lane-ceil') : null,
			rxArea: plNode ? plNode.querySelector('[data-role="rx-area"]') : null,
			txArea: plNode ? plNode.querySelector('[data-role="tx-area"]') : null,
			rxLine: plNode ? plNode.querySelector('[data-role="rx-line"]') : null,
			txLine: plNode ? plNode.querySelector('[data-role="tx-line"]') : null,
			rxDot: plNode ? plNode.querySelector('[data-role="rx-dot"]') : null,
			txDot: plNode ? plNode.querySelector('[data-role="tx-dot"]') : null,
			barsLayer: plNode ? plNode.querySelector('[data-role="bars-layer"]') : null,
			xLine: plNode ? plNode.querySelector('.zd-xhair-line') : null,
			xDl: plNode ? plNode.querySelector('.zd-xhair-dl') : null,
			xUl: plNode ? plNode.querySelector('.zd-xhair-ul') : null
		});
	}

	var state = {
		sig: sig,
		ceilByKey: ceilByKey,
		laneEls: laneEls,
		axisEls: axisEls,
		laneMeta: laneMeta,
		tsHist: tsHist,
		unit: unit,
		hoverRatio: null,
		hoverClientX: 0,
		hoverClientY: 0,
		showHover: null
	};

	function clearHover() {
		state.hoverRatio = null;
		if (tip) tip.style.display = 'none';
		for (var p = 0; p < laneEls.length; p++) {
			if (laneEls[p].xLine) laneEls[p].xLine.style.display = 'none';
			if (laneEls[p].xDl) laneEls[p].xDl.style.display = 'none';
			if (laneEls[p].xUl) laneEls[p].xUl.style.display = 'none';
		}
	}

	function showHover(ratio, clientX, clientY) {
		var curMeta = state.laneMeta;
		var curTs = state.tsHist;
		var curUnit = state.unit;
		var sampleCount = curMeta.length ? curMeta[0].rx.length : 0;
		if (sampleCount < 2) return;
		var idx = Math.max(0, Math.min(sampleCount - 1, Math.round(ratio * (sampleCount - 1))));
		var xPos = (idx / (sampleCount - 1)) * w;
		var lines = [];
		var ts = (curTs && curTs[idx]) ? zfmt.fmtClock(curTs[idx]) : '';
		if (ts) lines.push('<div class="zd-tip-ts">' + zfmt.escHtml(ts) + '</div>');

		for (var p = 0; p < laneEls.length; p++) {
			var meta = curMeta[p];
			var els = laneEls[p];
			if (!meta || !els) continue;
			var rxV = meta.rx[idx] != null ? meta.rx[idx] : 0;
			var txV = meta.tx[idx] != null ? meta.tx[idx] : 0;
			var ptRx = meta.pRx.pts[idx];
			var ptTx = meta.pTx.pts[idx];
			if (els.xLine) {
				els.xLine.setAttribute('x1', xPos.toFixed(1));
				els.xLine.setAttribute('x2', xPos.toFixed(1));
				els.xLine.style.display = '';
			}
			if (els.xDl && ptRx) {
				els.xDl.setAttribute('cx', ptRx[0].toFixed(1));
				els.xDl.setAttribute('cy', ptRx[1].toFixed(1));
				els.xDl.style.display = '';
			}
			if (els.xUl && ptTx) {
				els.xUl.setAttribute('cx', ptTx[0].toFixed(1));
				els.xUl.setAttribute('cy', ptTx[1].toFixed(1));
				els.xUl.style.display = '';
			}
			lines.push(
				'<div class="zd-tip-row">' +
				'<span class="zd-tip-name">' + zfmt.escHtml(meta.label) + '</span>' +
				'<span class="zd-tip-dl">↓ ' + zfmt.escHtml(zfmt.fmtRate(rxV, curUnit)) + '</span>' +
				'<span class="zd-tip-ul">↑ ' + zfmt.escHtml(zfmt.fmtRate(txV, curUnit)) + '</span>' +
				'</div>'
			);
		}
		if (tip && wrap) {
			var wr = wrap.getBoundingClientRect();
			tip.innerHTML = lines.join('');
			tip.style.display = 'block';
			var txX = clientX - wr.left + 14;
			if (txX + 240 > wr.width) txX = Math.max(8, clientX - wr.left - 252);
			var txY = Math.max(6, clientY - wr.top - 18);
			tip.style.left = txX.toFixed(0) + 'px';
			tip.style.top = txY.toFixed(0) + 'px';
		}
	}

	state.showHover = showHover;
	for (var p = 0; p < plots.length; p++) {
		plots[p].addEventListener('mousemove', function(ev) {
			var rect = this.getBoundingClientRect();
			if (!rect || rect.width <= 0) return;
			var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
			state.hoverRatio = ratio;
			state.hoverClientX = ev.clientX;
			state.hoverClientY = ev.clientY;
			showHover(ratio, ev.clientX, ev.clientY);
		});
		plots[p].addEventListener('mouseleave', clearHover);
	}

	container._zdLanesState = state;
}

/* ==================== v2.7.0 Wi-Fi Polar Signal Radar ==================== */

var RADAR_CX = 160;
var RADAR_CY = 130;

function fnv1aHash(str) {
	var s = String(str || '');
	var h = 2166136261;
	for (var i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = (typeof Math.imul === 'function') ? Math.imul(h, 16777619) : ((h * 16777619) >>> 0);
	}
	return h >>> 0;
}

function rssiToRadius(dbm) {
	var s = Math.max(-92, Math.min(-35, Number(dbm)));
	if (s >= -55)
		return 14 + ((-35 - s) / 20) * (35 - 14);
	if (s >= -70)
		return 35 + ((-55 - s) / 15) * (70 - 35);
	if (s >= -85)
		return 70 + ((-70 - s) / 15) * (104 - 70);
	return 104 + ((-85 - s) / 7) * (112 - 104);
}

function computeRadarLayout(clients, opts) {
	var o = opts || {};
	var bandFilter = o.bandFilter || 'all';
	var raw = Array.isArray(clients) ? clients : [];
	var wifi = [];
	var bandSet = {};

	for (var i = 0; i < raw.length; i++) {
		var c = raw[i];
		if (!c || c.type !== 'wifi' || c.signal_dbm == null || !isFinite(Number(c.signal_dbm)))
			continue;
		var bk = c.band_key || '5g';
		bandSet[bk] = true;
		if (bandFilter !== 'all' && bk !== bandFilter)
			continue;
		wifi.push(c);
	}

	var activeBands = Array.isArray(o.activeBands) && o.activeBands.length
		? o.activeBands
		: Object.keys(bandSet);
	var multiBand = (bandFilter === 'all' && activeBands.length > 1);

	var sectors = {
		'5g': [ -105 * Math.PI / 180, 45 * Math.PI / 180 ],
		'2g': [ 60 * Math.PI / 180, 200 * Math.PI / 180 ],
		'6g': [ 210 * Math.PI / 180, 250 * Math.PI / 180 ]
	};

	var counts = { total: wifi.length, strong: 0, good: 0, weak: 0 };
	var nodes = [];

	for (var j = 0; j < wifi.length; j++) {
		var wc = wifi[j];
		var sig = Number(wc.signal_dbm);
		if (sig >= -55) counts.strong++;
		else if (sig >= -70) counts.good++;
		else counts.weak++;

		var mac = String(wc.mac || ('idx-' + j)).toLowerCase();
		var bKey = wc.band_key || '5g';
		var r = rssiToRadius(sig);
		var hFrac = (fnv1aHash(mac) % 10000) / 10000;
		var sec = (multiBand && sectors[bKey]) ? sectors[bKey] : [ -Math.PI, Math.PI ];
		var angle = sec[0] + hFrac * (sec[1] - sec[0]);
		var x = RADAR_CX + r * Math.cos(angle);
		var y = RADAR_CY + r * Math.sin(angle);

		nodes.push({
			client: wc,
			mac: mac,
			bandKey: bKey,
			signal: sig,
			r: Math.round(r * 10) / 10,
			angle: angle,
			x: Math.round(x * 10) / 10,
			y: Math.round(y * 10) / 10,
			weak: (sig < -75 && !wc.ignore_signal_warn),
			active: Number(wc._rateTotal || 0) > 128000
		});
	}

	// Deterministic sort + 4-pass angular repulsion so nearby nodes never collide
	nodes.sort(function(a, b) {
		if (a.angle !== b.angle) return a.angle - b.angle;
		return a.mac < b.mac ? -1 : (a.mac > b.mac ? 1 : 0);
	});

	for (var pass = 0; pass < 4; pass++) {
		var moved = false;
		for (var a = 0; a < nodes.length; a++) {
			for (var b = a + 1; b < nodes.length; b++) {
				var dx = nodes[b].x - nodes[a].x;
				var dy = nodes[b].y - nodes[a].y;
				var dist = Math.sqrt(dx * dx + dy * dy);
				if (dist < 16) {
					var avgR = Math.max(18, (nodes[a].r + nodes[b].r) * 0.5);
					var step = Math.max(0.22, (16.5 - dist) / avgR) * 0.55;
					nodes[a].angle -= step;
					nodes[b].angle += step;
					nodes[a].x = Math.round(Math.max(16, Math.min(304, RADAR_CX + nodes[a].r * Math.cos(nodes[a].angle))) * 10) / 10;
					nodes[a].y = Math.round(Math.max(16, Math.min(244, RADAR_CY + nodes[a].r * Math.sin(nodes[a].angle))) * 10) / 10;
					nodes[b].x = Math.round(Math.max(16, Math.min(304, RADAR_CX + nodes[b].r * Math.cos(nodes[b].angle))) * 10) / 10;
					nodes[b].y = Math.round(Math.max(16, Math.min(244, RADAR_CY + nodes[b].r * Math.sin(nodes[b].angle))) * 10) / 10;
					moved = true;
				}
			}
		}
		if (!moved) break;
	}

	return { nodes: nodes, counts: counts };
}

function truncateLabel(name, maxUnits) {
	var s = String(name || '').trim();
	if (!s) return '';
	var out = '';
	var units = 0;
	for (var i = 0; i < s.length; i++) {
		var code = s.charCodeAt(i);
		var w = code > 127 ? 1.6 : 1;
		if (units + w > maxUnits)
			return out + '…';
		out += s.charAt(i);
		units += w;
	}
	return out;
}

function estimateLabelWidth(text) {
	var units = 0;
	for (var i = 0; i < text.length; i++)
		units += text.charCodeAt(i) > 127 ? 8.6 : 5.4;
	return Math.round(Math.min(82, Math.max(24, units + 8)) * 10) / 10;
}

function layoutRadarLabels(nodes, opts) {
	var o = opts || {};
	var maxLabels = (o.maxLabels != null && o.maxLabels > 0) ? Number(o.maxLabels) : 8;
	var minX = 4, maxX = 316, minY = 6, maxY = 254;
	var apR = 24.5;
	var lblH = 14;
	var pad = 2;

	var list = Array.isArray(nodes) ? nodes.slice() : [];
	if (!list.length) return [];

	// Phase 1: prioritize weak clients, then highest live rate, then weaker signal, then MAC
	list.sort(function(a, b) {
		if (!!a.weak !== !!b.weak) return a.weak ? -1 : 1;
		var ra = Number((a.client && a.client._rateTotal) || 0);
		var rb = Number((b.client && b.client._rateTotal) || 0);
		if (ra !== rb) return rb - ra;
		if (a.signal !== b.signal) return a.signal - b.signal;
		return a.mac < b.mac ? -1 : (a.mac > b.mac ? 1 : 0);
	});

	var placed = [];
	var placedBoxes = [];

	function boxesOverlap(a, b) {
		return !(a.x2 + pad <= b.x1 || b.x2 + pad <= a.x1 || a.y2 + pad <= b.y1 || b.y2 + pad <= a.y1);
	}

	function hitsAp(box) {
		var cx = Math.max(box.x1, Math.min(RADAR_CX, box.x2));
		var cy = Math.max(box.y1, Math.min(RADAR_CY, box.y2));
		var dx = cx - RADAR_CX;
		var dy = cy - RADAR_CY;
		return Math.sqrt(dx * dx + dy * dy) < apR;
	}

	function hitsNodeDot(box) {
		var dotR = 6.8;
		for (var k = 0; k < list.length; k++) {
			var nd = list[k];
			var nx = Math.max(box.x1, Math.min(nd.x, box.x2));
			var ny = Math.max(box.y1, Math.min(nd.y, box.y2));
			var dx = nx - nd.x;
			var dy = ny - nd.y;
			if (Math.sqrt(dx * dx + dy * dy) < dotR)
				return true;
		}
		return false;
	}

	function isValidBox(box) {
		if (box.x1 < minX || box.x2 > maxX || box.y1 < minY || box.y2 > maxY)
			return false;
		if (hitsAp(box))
			return false;
		if (hitsNodeDot(box))
			return false;
		for (var i = 0; i < placedBoxes.length; i++) {
			if (boxesOverlap(box, placedBoxes[i]))
				return false;
		}
		return true;
	}

	// Phase 2: greedy 10-direction candidate AABB placement
	for (var i = 0; i < list.length && placed.length < maxLabels; i++) {
		var n = list[i];
		var cl = n.client || {};
		var rawName = (cl._id && cl._id.name) || cl.alias || cl.dhcp_name || n.mac || '终端';
		var text = truncateLabel(rawName, 10);
		if (!text) continue;
		var w = estimateLabelWidth(text);
		var hw = w * 0.5;
		var hh = lblH * 0.5;

		var rdx = n.x - RADAR_CX;
		var rdy = n.y - RADAR_CY;
		var rlen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
		var ux = rdx / rlen;
		var uy = rdy / rlen;

		var candidates = [
			{ cx: n.x, cy: n.y - 16 },
			{ cx: n.x + hw + 10, cy: n.y - 10 },
			{ cx: n.x + hw + 11, cy: n.y },
			{ cx: n.x, cy: n.y + 16 },
			{ cx: n.x - hw - 10, cy: n.y + 10 },
			{ cx: n.x - hw - 11, cy: n.y },
			{ cx: n.x + ux * (hw + 14), cy: n.y + uy * 18 },
			{ cx: n.x + ux * (hw + 18), cy: n.y + uy * 28 },
			{ cx: n.x - uy * (hw + 12), cy: n.y + ux * 18 },
			{ cx: n.x + uy * (hw + 12), cy: n.y - ux * 18 }
		];

		for (var c = 0; c < candidates.length; c++) {
			var cx = Math.round(candidates[c].cx * 10) / 10;
			var cy = Math.round(candidates[c].cy * 10) / 10;
			var box = {
				x1: Math.round((cx - hw) * 10) / 10,
				y1: Math.round((cy - hh) * 10) / 10,
				x2: Math.round((cx + hw) * 10) / 10,
				y2: Math.round((cy + hh) * 10) / 10
			};
			if (isValidBox(box)) {
				placedBoxes.push(box);
				placed.push({
					mac: n.mac,
					text: text,
					x: cx,
					y: cy,
					box: box,
					anchor: 'middle'
				});
				break;
			}
		}
	}

	return placed;
}

function renderWifiRadar(container, clients, radios, opts) {
	if (!container) return;
	var o = opts || {};
	var unit = o.unit || 'bits';
	var lowPower = !!o.lowPower;
	var bandFilter = o.bandFilter || 'all';
	var radioList = Array.isArray(radios) ? radios : [];

	var bandLabels = { '5g': '5 GHz', '2g': '2.4 GHz', '6g': '6 GHz' };
	var activeBands = [];
	var seenBand = {};
	for (var r = 0; r < radioList.length; r++) {
		var bk = radioList[r].band_key || '5g';
		if (!seenBand[bk]) {
			seenBand[bk] = true;
			activeBands.push(bk);
		}
	}
	if (bandFilter !== 'all' && !seenBand[bandFilter])
		bandFilter = 'all';

	var layout = computeRadarLayout(clients, { bandFilter: bandFilter, activeBands: activeBands });
	var nodes = layout.nodes;
	var counts = layout.counts;
	var labels = layoutRadarLabels(nodes, { maxLabels: 8 });

	var idxByMac = {};
	var macList = [];
	for (var im = 0; im < nodes.length; im++) {
		idxByMac[nodes[im].mac] = im;
		macList.push(nodes[im].mac);
	}
	var radarSig = bandFilter + '|' + activeBands.join(',') + '|' + (lowPower ? 'L' : 'N') + '|' + macList.join(',');

	var labelsSvg = '';
	for (var li = 0; li < labels.length; li++) {
		var lb = labels[li];
		var bw = (lb.box.x2 - lb.box.x1).toFixed(1);
		var bh = (lb.box.y2 - lb.box.y1).toFixed(1);
		labelsSvg += '<g class="zd-radar-lbl" data-mac="' + zfmt.escHtml(lb.mac) + '" aria-hidden="true">' +
			'<rect class="zd-radar-lbl-bg" x="' + lb.box.x1.toFixed(1) + '" y="' + lb.box.y1.toFixed(1) + '" width="' + bw + '" height="' + bh + '" rx="4"/>' +
			'<text class="zd-radar-lbl-txt" x="' + lb.x.toFixed(1) + '" y="' + (lb.y + 3).toFixed(1) + '" text-anchor="' + lb.anchor + '">' + zfmt.escHtml(lb.text) + '</text>' +
			'</g>';
	}

	var defaultHud = nodes.length === 0
		? '当前筛选条件下无无线终端'
		: '悬停或聚焦点位查看信号详情 · 点击打开终端抽屉';

	// Fast incremental update path (preserves <svg>, node DOM identity, keyboard focus & halo animation phase)
	var prevState = container._zdRadarState;
	if (prevState && prevState.sig === radarSig && prevState.svg && prevState.nodeEls.length === nodes.length) {
		prevState.nodes = nodes;
		prevState.idxByMac = idxByMac;
		prevState.unit = unit;
		prevState.defaultHud = defaultHud;
		prevState.onSelectClient = o.onSelectClient;
		prevState.onChangeBand = o.onChangeBand;

		for (var pi = 0; pi < nodes.length; pi++) {
			var pn = nodes[pi];
			var pEl = prevState.nodeEls[pi];
			if (!pEl) continue;
			var pc = pn.client;
			var pName = (pc._id && pc._id.name) || pc.alias || pc.dhcp_name || pc.mac || '终端';
			var pBand = pc.band || bandLabels[pn.bandKey] || pn.bandKey;
			var pExp = (pc._exp && pc._exp.label) ? (pc._exp.label + ' ' + pc._exp.score + '分') : '';
			var pAria = pName + ' · ' + pBand + ' · ' + pn.signal + ' dBm' + (pExp ? (' · ' + pExp) : '');
			pEl.setAttribute('data-idx', String(pi));
			pEl.setAttribute('aria-label', pAria);
			if (pEl.classList) {
				pEl.classList.toggle('is-weak', !!pn.weak);
				pEl.classList.toggle('is-active', !!(pn.active && !lowPower));
			}
			var dot = pEl.querySelector ? pEl.querySelector('.zd-radar-dot') : null;
			var hit = pEl.querySelector ? pEl.querySelector('.zd-radar-hit') : null;
			var halo = pEl.querySelector ? pEl.querySelector('.zd-radar-halo') : null;
			var warnR = pEl.querySelector ? pEl.querySelector('.zd-radar-warn-ring') : null;
			if (dot) { dot.setAttribute('cx', String(pn.x)); dot.setAttribute('cy', String(pn.y)); }
			if (hit) { hit.setAttribute('cx', String(pn.x)); hit.setAttribute('cy', String(pn.y)); }
			if (halo) {
				halo.setAttribute('cx', String(pn.x));
				halo.setAttribute('cy', String(pn.y));
				if (halo.style) halo.style.display = (pn.active && !lowPower) ? '' : 'none';
			}
			if (warnR) {
				warnR.setAttribute('cx', String(pn.x));
				warnR.setAttribute('cy', String(pn.y));
				if (warnR.style) warnR.style.display = pn.weak ? '' : 'none';
			}
		}

		if (prevState.labelsLayer)
			prevState.labelsLayer.innerHTML = labelsSvg;
		if (prevState.countEl) prevState.countEl.textContent = counts.total + ' 台在线';
		if (prevState.strongEl) prevState.strongEl.textContent = String(counts.strong);
		if (prevState.goodEl) prevState.goodEl.textContent = String(counts.good);
		if (prevState.weakEl) prevState.weakEl.textContent = String(counts.weak);

		if (container._zdRadarHoverMac)
			prevState.applySpotlight(container._zdRadarHoverMac);
		else if (prevState.hud)
			prevState.hud.textContent = defaultHud;
		return;
	}

	var pillsHtml = '<button type="button" class="zd-radar-pill' + (bandFilter === 'all' ? ' is-active' : '') + '" data-rband="all">全部</button>';
	for (var b = 0; b < activeBands.length; b++) {
		var bId = activeBands[b];
		pillsHtml += '<button type="button" class="zd-radar-pill is-band-' + zfmt.escHtml(bId) + (bandFilter === bId ? ' is-active' : '') + '" data-rband="' + zfmt.escHtml(bId) + '">' + zfmt.escHtml(bandLabels[bId] || bId) + '</button>';
	}

	var nodesSvg = '';
	for (var i = 0; i < nodes.length; i++) {
		var n = nodes[i];
		var c = n.client;
		var name = (c._id && c._id.name) || c.alias || c.dhcp_name || c.mac || '终端';
		var bandTxt = c.band || bandLabels[n.bandKey] || n.bandKey;
		var expLabel = (c._exp && c._exp.label) ? (c._exp.label + ' ' + c._exp.score + '分') : '';
		var aria = name + ' · ' + bandTxt + ' · ' + n.signal + ' dBm' + (expLabel ? (' · ' + expLabel) : '');
		var cls = 'zd-radar-node is-band-' + zfmt.escHtml(n.bandKey) + (n.weak ? ' is-weak' : '') + (n.active && !lowPower ? ' is-active' : '');
		nodesSvg += '<g class="' + cls + '" tabindex="0" role="button" data-idx="' + i + '" data-mac="' + zfmt.escHtml(n.mac) + '" aria-label="' + zfmt.escHtml(aria) + '">' +
			'<circle class="zd-radar-halo" cx="' + n.x + '" cy="' + n.y + '" r="10.5"' + (n.active && !lowPower ? '' : ' style="display:none"') + '/>' +
			'<circle class="zd-radar-warn-ring" cx="' + n.x + '" cy="' + n.y + '" r="9.5" fill="none" stroke="var(--zd-warn)" stroke-width="1.4" stroke-dasharray="3 2"' + (n.weak ? '' : ' style="display:none"') + '/>' +
			'<circle class="zd-radar-hit" cx="' + n.x + '" cy="' + n.y + '" r="11" fill="transparent"/>' +
			'<circle class="zd-radar-dot" cx="' + n.x + '" cy="' + n.y + '" r="5.2"/>' +
			'</g>';
	}

	var emptyOverlay = nodes.length === 0
		? '<div class="zd-radar-empty">当前暂无在线无线终端</div>'
		: '';

	container.innerHTML = '' +
		'<div class="zd-card-head">' +
		'<div class="zd-card-title-grp">' +
		'<span class="zd-card-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg></span>' +
		'<h3>Wi-Fi 信号极坐标雷达</h3>' +
		'<span class="zd-head-hint" data-role="radar-count">' + counts.total + ' 台在线</span>' +
		'</div>' +
		'<div class="zd-radar-pills" role="group" aria-label="频段筛选">' + pillsHtml + '</div>' +
		'</div>' +
		'<div class="zd-radar-body">' +
		'<div class="zd-radar-stage">' +
		'<svg class="zd-radar-svg" viewBox="0 0 320 260" role="img" aria-label="Wi-Fi 客户端信号强度雷达图">' +
		'<circle class="zd-radar-ring is-outer" cx="160" cy="130" r="104"/>' +
		'<circle class="zd-radar-ring is-mid" cx="160" cy="130" r="70"/>' +
		'<circle class="zd-radar-ring is-inner" cx="160" cy="130" r="35"/>' +
		'<line class="zd-radar-axis" x1="52" y1="130" x2="268" y2="130"/>' +
		'<line class="zd-radar-axis" x1="160" y1="22" x2="160" y2="238"/>' +
		'<text class="zd-radar-rlabel" x="164" y="92">-55</text>' +
		'<text class="zd-radar-rlabel" x="164" y="57">-70</text>' +
		'<text class="zd-radar-rlabel" x="164" y="23">-85 dBm</text>' +
		'<circle class="zd-radar-ap-ring" cx="160" cy="130" r="10"/>' +
		'<circle class="zd-radar-ap" cx="160" cy="130" r="4"/>' +
		'<text class="zd-radar-ap-lbl" x="160" y="147" text-anchor="middle">AP</text>' +
		nodesSvg +
		'<g data-role="radar-labels">' + labelsSvg + '</g>' +
		'</svg>' +
		emptyOverlay +
		'</div>' +
		'<div class="zd-radar-hud" data-zd="radar-hud" aria-live="polite">' + zfmt.escHtml(defaultHud) + '</div>' +
		'<div class="zd-radar-foot">' +
		'<span class="zd-rf-chip"><i class="zd-rf-dot is-ok"></i>极佳 ≥-55 <strong data-role="rf-strong">' + counts.strong + '</strong></span>' +
		'<span class="zd-rf-chip"><i class="zd-rf-dot is-good"></i>良好 -55~-70 <strong data-role="rf-good">' + counts.good + '</strong></span>' +
		'<span class="zd-rf-chip"><i class="zd-rf-dot is-weak"></i>偏弱 &lt;-70 <strong data-role="rf-weak">' + counts.weak + '</strong></span>' +
		'</div>' +
		'</div>';

	var svg = container.querySelector('.zd-radar-svg');
	var hud = container.querySelector('[data-zd="radar-hud"]');
	var labelsLayer = container.querySelector('[data-role="radar-labels"]');
	var nodeEls = container.querySelectorAll('.zd-radar-node');

	var rState = {
		sig: radarSig,
		svg: svg,
		hud: hud,
		labelsLayer: labelsLayer,
		countEl: container.querySelector('[data-role="radar-count"]'),
		strongEl: container.querySelector('[data-role="rf-strong"]'),
		goodEl: container.querySelector('[data-role="rf-good"]'),
		weakEl: container.querySelector('[data-role="rf-weak"]'),
		nodeEls: nodeEls,
		nodes: nodes,
		idxByMac: idxByMac,
		unit: unit,
		defaultHud: defaultHud,
		onSelectClient: o.onSelectClient,
		onChangeBand: o.onChangeBand,
		applySpotlight: null
	};

	function showNodeHud(idx) {
		var item = rState.nodes[idx];
		if (!item || !hud) return;
		var cl = item.client;
		var nm = (cl._id && cl._id.name) || cl.alias || cl.dhcp_name || cl.mac || '终端';
		var bd = cl.band || bandLabels[item.bandKey] || item.bandKey;
		var ssid = cl.ssid ? (' · ' + cl.ssid) : '';
		var nego = (cl.tx_rate_mbps || cl.rx_rate_mbps)
			? (' · 协商 ' + Math.round(cl.tx_rate_mbps || 0) + '/' + Math.round(cl.rx_rate_mbps || 0) + ' Mbps')
			: '';
		var rate = cl._rateTotal > 0 ? (' · 实时 ' + zfmt.fmtRate(cl._rateTotal, rState.unit)) : '';
		var score = (cl._exp && cl._exp.label) ? (' · ' + cl._exp.label + ' ' + cl._exp.score + '分') : '';
		var warnTag = item.weak ? '<span class="zd-radar-warn-tag">⚠ 信号偏弱</span> ' : '';
		hud.innerHTML = warnTag + '<strong>' + zfmt.escHtml(nm) + '</strong><span>' +
			zfmt.escHtml(bd + ssid + ' · ' + item.signal + ' dBm' + nego + rate + score) + '</span>';
	}

	function clearSpotlight() {
		container._zdRadarHoverMac = null;
		if (svg && svg.classList) svg.classList.remove('has-spotlight');
		for (var i = 0; i < rState.nodeEls.length; i++)
			if (rState.nodeEls[i].classList) rState.nodeEls[i].classList.remove('is-spot');
		var curLbls = svg ? svg.querySelectorAll('.zd-radar-lbl') : [];
		for (var j = 0; j < curLbls.length; j++)
			if (curLbls[j].classList) curLbls[j].classList.remove('is-spot');
		if (hud) hud.textContent = rState.defaultHud;
	}

	function applyRadarSpotlight(mac) {
		if (!mac || rState.idxByMac[mac] == null) {
			clearSpotlight();
			return;
		}
		container._zdRadarHoverMac = mac;
		if (svg && svg.classList) svg.classList.add('has-spotlight');
		for (var i = 0; i < rState.nodeEls.length; i++) {
			var nMac = rState.nodeEls[i].getAttribute('data-mac');
			if (rState.nodeEls[i].classList) rState.nodeEls[i].classList.toggle('is-spot', nMac === mac);
		}
		var curLbls = svg ? svg.querySelectorAll('.zd-radar-lbl') : [];
		for (var j = 0; j < curLbls.length; j++) {
			var lMac = curLbls[j].getAttribute('data-mac');
			if (curLbls[j].classList) curLbls[j].classList.toggle('is-spot', lMac === mac);
		}
		showNodeHud(rState.idxByMac[mac]);
	}

	rState.applySpotlight = applyRadarSpotlight;
	container._zdRadarState = rState;

	var pillEls = container.querySelectorAll('.zd-radar-pill');
	for (var pIdx = 0; pIdx < pillEls.length; pIdx++) {
		pillEls[pIdx].addEventListener('click', function() {
			var nextBand = this.getAttribute('data-rband') || 'all';
			if (typeof rState.onChangeBand === 'function')
				rState.onChangeBand(nextBand);
		});
	}

	if (svg) svg.addEventListener('mouseleave', clearSpotlight);

	for (var ni = 0; ni < nodeEls.length; ni++) {
		nodeEls[ni].addEventListener('mouseenter', function() {
			applyRadarSpotlight(this.getAttribute('data-mac'));
		});
		nodeEls[ni].addEventListener('focus', function() {
			applyRadarSpotlight(this.getAttribute('data-mac'));
		});
		nodeEls[ni].addEventListener('mouseleave', clearSpotlight);
		nodeEls[ni].addEventListener('blur', clearSpotlight);
		nodeEls[ni].addEventListener('click', function() {
			var mac = this.getAttribute('data-mac');
			if (mac && typeof rState.onSelectClient === 'function')
				rState.onSelectClient(mac);
		});
		nodeEls[ni].addEventListener('keydown', function(ev) {
			if (ev.key === 'Enter' || ev.key === ' ') {
				ev.preventDefault();
				var mac = this.getAttribute('data-mac');
				if (mac && typeof rState.onSelectClient === 'function')
					rState.onSelectClient(mac);
			}
		});
	}

	if (container._zdRadarHoverMac)
		applyRadarSpotlight(container._zdRadarHoverMac);
}

/* ==================== v2.7.0 5-Minute Network Quality Heatmap Strip ==================== */

var HM_LEVEL_LABELS = {
	ok: '正常',
	warn: '波动',
	bad: '异常',
	down: '断线'
};

function renderQualityHeatmap(container, qualityHist, opts) {
	if (!container) return;
	var o = opts || {};
	var unit = o.unit || 'bits';
	var list = Array.isArray(qualityHist) ? qualityHist : [];
	var cnt = { ok: 0, warn: 0, bad: 0, down: 0 };

	for (var i = 0; i < list.length; i++) {
		var lv = list[i] && list[i].level;
		if (cnt[lv] != null) cnt[lv]++;
		else cnt.ok++;
	}

	var availPct = list.length > 0 ? Math.round(((list.length - cnt.down) / list.length) * 100) : 100;
	var padCount = list.length < 20 ? (20 - list.length) : 0;
	var cellsHtml = '';

	for (var p = 0; p < padCount; p++) {
		cellsHtml += '<span class="zd-hm-cell is-empty" aria-hidden="true"></span>';
	}
	for (var j = 0; j < list.length; j++) {
		var s = list[j] || {};
		var level = HM_LEVEL_LABELS[s.level] ? s.level : 'ok';
		var clk = s.ts ? zfmt.fmtClock(s.ts) : '--:--:--';
		var lbl = clk + ' · ' + HM_LEVEL_LABELS[level] + ' · ' + (s.reason || '');
		cellsHtml += '<button type="button" class="zd-hm-cell is-' + level + '" data-hidx="' + j + '" aria-label="' + zfmt.escHtml(lbl) + '"></button>';
	}

	function formatDetail(sample) {
		if (!sample) return '等待采集链路质量样本…';
		var lv = HM_LEVEL_LABELS[sample.level] ? sample.level : 'ok';
		var clk = sample.ts ? zfmt.fmtClock(sample.ts) : '--:--:--';
		var extra = '';
		if (sample.primary === 'fm350' && sample.sinr != null)
			extra += ' · SINR ' + sample.sinr + ' dB';
		if (sample.primary === 'fm350' && sample.rsrp != null)
			extra += ' / RSRP ' + sample.rsrp + ' dBm';
		return '<span class="zd-hm-badge is-' + lv + '">' + zfmt.escHtml(HM_LEVEL_LABELS[lv]) + '</span>' +
			'<span class="zd-hm-ts">' + zfmt.escHtml(clk) + '</span>' +
			'<span class="zd-hm-reason">' + zfmt.escHtml(sample.reason || '') + '</span>' +
			'<span class="zd-hm-meta">' + zfmt.escHtml('↓' + zfmt.fmtRate(sample.rx || 0, unit) + ' ↑' + zfmt.fmtRate(sample.tx || 0, unit) + ' · CPU ' + (sample.cpuPct || 0) + '%' + extra) + '</span>';
	}

	var latest = list.length ? list[list.length - 1] : null;
	var summaryTxt = '在线率 ' + availPct + '% · 正常 ' + cnt.ok + ' / 波动 ' + cnt.warn + ' / 异常 ' + cnt.bad + (cnt.down > 0 ? (' / 断线 ' + cnt.down) : '');

	container.innerHTML = '' +
		'<div class="zd-hm-head">' +
		'<span class="zd-hm-title">近 5 分钟链路质量热力条</span>' +
		'<span class="zd-hm-summary">' + zfmt.escHtml(summaryTxt) + '</span>' +
		'</div>' +
		'<div class="zd-hm-strip" role="group" aria-label="近 5 分钟链路质量采样条">' + cellsHtml + '</div>' +
		'<div class="zd-hm-detail" data-zd="hm-detail" aria-live="polite">' + formatDetail(latest) + '</div>' +
		'<div class="zd-hm-legend">' +
		'<span class="zd-hm-leg"><i class="zd-hm-swatch is-ok"></i>正常</span>' +
		'<span class="zd-hm-leg"><i class="zd-hm-swatch is-warn"></i>波动</span>' +
		'<span class="zd-hm-leg"><i class="zd-hm-swatch is-bad"></i>异常</span>' +
		'<span class="zd-hm-leg"><i class="zd-hm-swatch is-down"></i>断线</span>' +
		'</div>';

	var detailEl = container.querySelector('[data-zd="hm-detail"]');
	var cellEls = container.querySelectorAll('button.zd-hm-cell');
	for (var ci = 0; ci < cellEls.length; ci++) {
		cellEls[ci].addEventListener('mouseenter', function() {
			var idx = Number(this.getAttribute('data-hidx'));
			if (detailEl && list[idx]) detailEl.innerHTML = formatDetail(list[idx]);
		});
		cellEls[ci].addEventListener('focus', function() {
			var idx = Number(this.getAttribute('data-hidx'));
			if (detailEl && list[idx]) detailEl.innerHTML = formatDetail(list[idx]);
		});
		cellEls[ci].addEventListener('click', function() {
			var idx = Number(this.getAttribute('data-hidx'));
			if (detailEl && list[idx]) detailEl.innerHTML = formatDetail(list[idx]);
		});
	}
}

/* ==================== v2.7.0 Conntrack Protocol Donut & Top Active Clients ==================== */

function renderConntrackInsights(container, conntrack, clients, opts) {
	if (!container) return;
	var o = opts || {};
	var unit = o.unit || 'bits';
	var ct = conntrack || {};
	var count = Math.max(0, Number(ct.count || 0));
	var max = Math.max(0, Number(ct.max || 0));
	var sampled = Math.max(0, Number(ct.sampled || 0));
	var protos = ct.protocols || {};

	var buckets = [
		{ key: 'https', label: 'HTTPS', sub: '443/TCP', color: 'var(--zd-accent)', val: Math.max(0, Number(protos.https || 0)) },
		{ key: 'quic',  label: 'QUIC',  sub: '443/UDP', color: 'var(--zd-ul)',     val: Math.max(0, Number(protos.quic || 0)) },
		{ key: 'dns',   label: 'DNS',   sub: '53/853',  color: 'var(--zd-ok)',     val: Math.max(0, Number(protos.dns || 0)) },
		{ key: 'http',  label: 'HTTP',  sub: '80/TCP',  color: 'var(--zd-warn)',   val: Math.max(0, Number(protos.http || 0)) },
		{ key: 'other', label: '其他',  sub: 'Other',   color: 'var(--zd-muted)',  val: Math.max(0, Number(protos.other || 0)) }
	];

	var protoTotal = 0;
	for (var i = 0; i < buckets.length; i++)
		protoTotal += buckets[i].val;

	var r = 50;
	var C = 2 * Math.PI * r;
	var arcsSvg = '';
	var offset = 0;

	if (protoTotal > 0) {
		for (var b = 0; b < buckets.length; b++) {
			var bk = buckets[b];
			if (bk.val <= 0) continue;
			var seg = (bk.val / protoTotal) * C;
			var gap = Math.max(0, C - seg);
			arcsSvg += '<circle class="zd-ct-arc" cx="70" cy="70" r="' + r + '" fill="none" stroke="' + bk.color + '" stroke-width="15" ' +
				'stroke-dasharray="' + seg.toFixed(2) + ' ' + gap.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 70 70)"/>';
			offset += seg;
		}
	}

	var isEmptyCt = (count === 0 && protoTotal === 0);
	var utilSub = isEmptyCt
		? '暂无活跃连接'
		: (max > 0 ? ('占上限 ' + Math.min(100, Math.round((count / max) * 100)) + '%') : '活跃连接');

	var legendHtml = '';
	for (var l = 0; l < buckets.length; l++) {
		var item = buckets[l];
		var pct = protoTotal > 0 ? Math.round((item.val / protoTotal) * 100) : 0;
		legendHtml += '<div class="zd-ct-leg-row">' +
			'<span class="zd-ct-leg-k"><i class="zd-ct-swatch" style="background:' + item.color + '"></i>' +
			'<strong>' + zfmt.escHtml(item.label) + '</strong><small>' + zfmt.escHtml(item.sub) + '</small></span>' +
			'<span class="zd-ct-leg-v">' + item.val + ' <em>' + pct + '%</em></span>' +
			'</div>';
	}

	var sampledNote = (sampled >= 8000 && count > sampled)
		? '<div class="zd-ct-note">分布基于前 8,000 条连接抽样</div>'
		: '';

	// Right side: Top 5 Active Clients (by live throughput; idle fallback to active conns)
	var cliList = Array.isArray(clients) ? clients : [];
	var hasTraffic = false;
	for (var cIdx = 0; cIdx < cliList.length; cIdx++) {
		if (Number(cliList[cIdx]._rateTotal || 0) > 0) {
			hasTraffic = true;
			break;
		}
	}

	var ranked = [];
	for (var k = 0; k < cliList.length; k++) {
		var cli = cliList[k];
		if (!cli) continue;
		var metric = hasTraffic ? Number(cli._rateTotal || 0) : Number(cli.conns || 0);
		if (metric > 0)
			ranked.push({ client: cli, metric: metric });
	}
	ranked.sort(function(a, b) { return b.metric - a.metric; });
	ranked = ranked.slice(0, 5);

	var modeLabel = hasTraffic ? '按实时速率' : '按活跃连接';
	var topHtml = '';
	if (!ranked.length) {
		topHtml = '<div class="zd-top-empty">当前暂无活跃流量或连接终端</div>';
	} else {
		var maxMetric = ranked[0].metric || 1;
		for (var t = 0; t < ranked.length; t++) {
			var row = ranked[t];
			var rc = row.client;
			var rName = (rc._id && rc._id.name) || rc.alias || rc.dhcp_name || rc.ip || rc.mac || '终端';
			var pctW = Math.max(5, Math.min(100, Math.round((row.metric / maxMetric) * 100)));
			var primaryVal = hasTraffic ? zfmt.fmtRate(row.metric, unit) : (row.metric + ' 连接');
			var subVal = hasTraffic ? ((rc.conns || 0) + ' 连接') : (rc.ip || '');
			var macAttr = String(rc.mac || '').toLowerCase();
			topHtml += '<button type="button" class="zd-top-cli-row" data-mac="' + zfmt.escHtml(macAttr) + '" aria-label="' + zfmt.escHtml(rName + ' · ' + primaryVal) + '">' +
				'<div class="zd-top-cli-head">' +
				'<span class="zd-top-cli-name"><em class="zd-top-rank">' + (t + 1) + '</em>' + zfmt.escHtml(rName) + '</span>' +
				'<span class="zd-top-cli-val">' + zfmt.escHtml(primaryVal) + (subVal ? (' <small>' + zfmt.escHtml(subVal) + '</small>') : '') + '</span>' +
				'</div>' +
				'<div class="zd-top-bar"><span class="zd-top-bar-fill" style="width:' + pctW + '%"></span></div>' +
				'</button>';
		}
	}

	container.innerHTML = '' +
		'<div class="zd-card-head">' +
		'<div class="zd-card-title-grp">' +
		'<span class="zd-card-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg></span>' +
		'<h3>实时连接协议与活跃排行</h3>' +
		'</div>' +
		'<span class="zd-ct-mode-badge">' + zfmt.escHtml(modeLabel) + '</span>' +
		'</div>' +
		'<div class="zd-ct-grid">' +
		'<div class="zd-ct-donut-col">' +
		'<svg class="zd-ct-donut" viewBox="0 0 140 140" role="img" aria-label="实时连接追踪协议分布环">' +
		'<circle class="zd-ct-track" cx="70" cy="70" r="' + r + '" fill="none" stroke-width="15"/>' +
		arcsSvg +
		'<text class="zd-ct-total" x="70" y="68" text-anchor="middle">' + zfmt.escHtml(String(count)) + '</text>' +
		'<text class="zd-ct-sub" x="70" y="85" text-anchor="middle">' + zfmt.escHtml(utilSub) + '</text>' +
		'</svg>' +
		'<div class="zd-ct-legend">' + legendHtml + sampledNote + '</div>' +
		'</div>' +
		'<div class="zd-ct-top-col">' +
		'<div class="zd-top-title">Top 5 活跃终端</div>' +
		'<div class="zd-top-list">' + topHtml + '</div>' +
		'</div>' +
		'</div>';

	var rowEls = container.querySelectorAll('.zd-top-cli-row');
	for (var ri = 0; ri < rowEls.length; ri++) {
		rowEls[ri].addEventListener('click', function() {
			var mac = this.getAttribute('data-mac');
			if (mac && typeof o.onSelectClient === 'function')
				o.onSelectClient(mac);
		});
	}
}

function destroyCharts(lanesHost, radarHost) {
	if (lanesHost) lanesHost._zdLanesState = null;
	if (radarHost) {
		radarHost._zdRadarHoverMac = null;
		radarHost._zdRadarState = null;
	}
}

return baseclass.extend({
	niceCeiling: niceCeiling,
	dampCeiling: dampCeiling,
	buildSmoothPath: buildSmoothPath,
	renderKpiSparkline: renderKpiSparkline,
	renderMiniRateSparkline: renderMiniRateSparkline,
	renderSignalSparkline: renderSignalSparkline,
	renderSpectrumBar: renderSpectrumBar,
	renderThroughputLanes: renderThroughputLanes,
	computeRadarLayout: computeRadarLayout,
	layoutRadarLabels: layoutRadarLabels,
	renderWifiRadar: renderWifiRadar,
	renderQualityHeatmap: renderQualityHeatmap,
	renderConntrackInsights: renderConntrackInsights,
	destroyCharts: destroyCharts
});
