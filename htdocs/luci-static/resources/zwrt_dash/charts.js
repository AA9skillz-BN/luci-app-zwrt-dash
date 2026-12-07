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
	var nice = norm <= 1.2 ? 1.2 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
	var ceilDisplay = nice * exp;
	return unit === 'bytes' ? ceilDisplay : (ceilDisplay / 8);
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

	var laneMeta = [];
	var html = '<div class="zd-lanes-wrap">';

	for (var i = 0; i < lanes.length; i++) {
		var ln = lanes[i];
		var rx = (ln.rx && ln.rx.length) ? ln.rx : [ 0, 0 ];
		var tx = (ln.tx && ln.tx.length) ? ln.tx : [ 0, 0 ];
		var maxV = niceCeiling(Math.max(ln.peakRx || 0, ln.peakTx || 0, ln.curRx || 0, ln.curTx || 0), unit);
		var pRx = buildSmoothPath(rx, w, h, maxV, 8, 4);
		var pTx = buildSmoothPath(tx, w, h, maxV, 8, 4);
		var gidDl = nextId('zdLaneDl');
		var gidUl = nextId('zdLaneUl');
		var lastRx = pRx.pts.length ? pRx.pts[pRx.pts.length - 1] : null;
		var lastTx = pTx.pts.length ? pTx.pts[pTx.pts.length - 1] : null;

		laneMeta.push({
			label: ln.title,
			rx: rx,
			tx: tx,
			maxV: maxV,
			pRx: pRx,
			pTx: pTx
		});

		html += '' +
			'<div class="zd-lane" data-lane-idx="' + i + '">' +
			'<div class="zd-lane-stat">' +
			'<div class="zd-lane-title">' + zfmt.escHtml(ln.title) + '</div>' +
			'<div class="zd-lane-cur"><span class="zd-dot-dl"></span><span class="zd-arrow">↓</span> <strong>' + zfmt.escHtml(zfmt.fmtRate(ln.curRx, unit)) + '</strong></div>' +
			'<div class="zd-lane-cur zd-lane-cur-ul"><span class="zd-dot-ul"></span><span class="zd-arrow">↑</span> <span>' + zfmt.escHtml(zfmt.fmtRate(ln.curTx, unit)) + '</span></div>' +
			'<div class="zd-lane-peak">峰值 ↓ ' + zfmt.escHtml(zfmt.fmtRate(ln.peakRx, unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(ln.peakTx, unit)) + '</div>' +
			'</div>' +
			'<div class="zd-lane-plot">' +
			'<span class="zd-lane-ceil">' + zfmt.escHtml(zfmt.fmtRate(maxV, unit)) + '</span>' +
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
				? renderBarsSvg(rx, tx, w, h, maxV)
				: (
					(pRx.area ? '<path d="' + pRx.area + '" fill="url(#' + gidDl + ')"/>' : '') +
					(pTx.area ? '<path d="' + pTx.area + '" fill="url(#' + gidUl + ')"/>' : '') +
					(pTx.line ? '<path d="' + pTx.line + '" fill="none" stroke="var(--zd-ul)" stroke-width="1.65" stroke-linecap="round"/>' : '') +
					(pRx.line ? '<path d="' + pRx.line + '" fill="none" stroke="var(--zd-dl)" stroke-width="2.1" stroke-linecap="round"/>' : '') +
					(lastTx ? '<circle cx="' + lastTx[0].toFixed(1) + '" cy="' + lastTx[1].toFixed(1) + '" r="2.7" fill="var(--zd-ul)"/>' : '') +
					(lastRx ? '<circle cx="' + lastRx[0].toFixed(1) + '" cy="' + lastRx[1].toFixed(1) + '" r="3.2" fill="var(--zd-dl)"/>' : '')
				)) +
			'<line class="zd-xhair-line" x1="0" y1="0" x2="0" y2="' + h + '" style="display:none"/>' +
			'<circle class="zd-xhair-dl" cx="0" cy="0" r="3.8" style="display:none"/>' +
			'<circle class="zd-xhair-ul" cx="0" cy="0" r="3.2" style="display:none"/>' +
			'</svg>' +
			'</div>' +
			'</div>';
	}

	var totalSpanSec = tsHist && tsHist.length >= 2
		? Math.max(15, Math.round((tsHist[tsHist.length - 1] - tsHist[0]) / 1000))
		: 300;
	var fmtSpan = function(sec) {
		if (sec >= 60) return '-' + Math.round(sec / 60) + ' 分钟';
		return '-' + Math.round(sec) + ' 秒';
	};
	html += '' +
		'<div class="zd-lane-axis">' +
		'<span>' + fmtSpan(totalSpanSec) + '</span>' +
		'<span>' + fmtSpan(totalSpanSec * 0.6) + '</span>' +
		'<span>' + fmtSpan(totalSpanSec * 0.3) + '</span>' +
		'<span>现在</span>' +
		'</div>' +
		'<div class="zd-chart-tip" style="display:none"></div>' +
		'</div>';

	container.innerHTML = html;

	// Bind synchronized crosshair hover across all lanes
	var wrap = container.querySelector('.zd-lanes-wrap');
	var tip = container.querySelector('.zd-chart-tip');
	var plots = container.querySelectorAll('.zd-lane-plot');

	function clearHover() {
		if (tip) tip.style.display = 'none';
		for (var p = 0; p < plots.length; p++) {
			var line = plots[p].querySelector('.zd-xhair-line');
			var cDl = plots[p].querySelector('.zd-xhair-dl');
			var cUl = plots[p].querySelector('.zd-xhair-ul');
			if (line) line.style.display = 'none';
			if (cDl) cDl.style.display = 'none';
			if (cUl) cUl.style.display = 'none';
		}
	}

	function showHover(ratio, clientX, clientY) {
		var sampleCount = laneMeta.length ? laneMeta[0].rx.length : 0;
		if (sampleCount < 2) return;
		var idx = Math.max(0, Math.min(sampleCount - 1, Math.round(ratio * (sampleCount - 1))));
		var xPos = (idx / (sampleCount - 1)) * w;
		var lines = [];
		var ts = (tsHist && tsHist[idx]) ? zfmt.fmtClock(tsHist[idx]) : '';
		if (ts) lines.push('<div class="zd-tip-ts">' + zfmt.escHtml(ts) + '</div>');

		for (var p = 0; p < plots.length; p++) {
			var meta = laneMeta[p];
			if (!meta) continue;
			var line = plots[p].querySelector('.zd-xhair-line');
			var cDl = plots[p].querySelector('.zd-xhair-dl');
			var cUl = plots[p].querySelector('.zd-xhair-ul');
			var rxV = meta.rx[idx] != null ? meta.rx[idx] : 0;
			var txV = meta.tx[idx] != null ? meta.tx[idx] : 0;
			var ptRx = meta.pRx.pts[idx];
			var ptTx = meta.pTx.pts[idx];
			if (line) {
				line.setAttribute('x1', xPos.toFixed(1));
				line.setAttribute('x2', xPos.toFixed(1));
				line.style.display = '';
			}
			if (cDl && ptRx) {
				cDl.setAttribute('cx', ptRx[0].toFixed(1));
				cDl.setAttribute('cy', ptRx[1].toFixed(1));
				cDl.style.display = '';
			}
			if (cUl && ptTx) {
				cUl.setAttribute('cx', ptTx[0].toFixed(1));
				cUl.setAttribute('cy', ptTx[1].toFixed(1));
				cUl.style.display = '';
			}
			lines.push(
				'<div class="zd-tip-row">' +
				'<span class="zd-tip-name">' + zfmt.escHtml(meta.label) + '</span>' +
				'<span class="zd-tip-dl">↓ ' + zfmt.escHtml(zfmt.fmtRate(rxV, unit)) + '</span>' +
				'<span class="zd-tip-ul">↑ ' + zfmt.escHtml(zfmt.fmtRate(txV, unit)) + '</span>' +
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

	for (var p = 0; p < plots.length; p++) {
		plots[p].addEventListener('mousemove', function(ev) {
			var rect = this.getBoundingClientRect();
			if (rect.width <= 0) return;
			var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
			showHover(ratio, ev.clientX, ev.clientY);
		});
		plots[p].addEventListener('mouseleave', clearHover);
	}
}

return baseclass.extend({
	niceCeiling: niceCeiling,
	buildSmoothPath: buildSmoothPath,
	renderKpiSparkline: renderKpiSparkline,
	renderMiniRateSparkline: renderMiniRateSparkline,
	renderSignalSparkline: renderSignalSparkline,
	renderSpectrumBar: renderSpectrumBar,
	renderThroughputLanes: renderThroughputLanes
});
