'use strict';
'require baseclass';

/*
 * ZWRT Dashboard — Motion Activity Adapter & Fiber-Optic Beam Math
 * Delegates to luci-theme-zwrt's window.zwrtMotion when available, and provides
 * an equivalent zero-dependency local fallback on third-party themes.
 * SPDX-License-Identifier: MIT
 */

function getGlobalMotion() {
	if (typeof window !== 'undefined' && window && window.zwrtMotion &&
		typeof window.zwrtMotion.getProfile === 'function' &&
		typeof window.zwrtMotion.observe === 'function' &&
		typeof window.zwrtMotion.bindTilt === 'function') {
		return window.zwrtMotion;
	}
	return null;
}

function safeMatchMedia(query) {
	try {
		return (typeof window !== 'undefined' && window && typeof window.matchMedia === 'function')
			? window.matchMedia(query)
			: null;
	} catch (e) {
		return null;
	}
}

function localGetProfile() {
	var reducedMql = safeMatchMedia('(prefers-reduced-motion: reduce)');
	var coarseMql = safeMatchMedia('(pointer: coarse)');
	var reduced = !!(reducedMql && reducedMql.matches);
	var coarse = !!(coarseMql && coarseMql.matches);
	var rootEl = (typeof document !== 'undefined' && document) ? document.documentElement : null;
	var auroraOff = !!(rootEl && rootEl.getAttribute && rootEl.getAttribute('data-aurora-motion') === 'off');
	var ambientOff = reduced || auroraOff;
	var hidden = !!(typeof document !== 'undefined' && document && document.visibilityState === 'hidden');
	var dpr = (typeof window !== 'undefined' && window && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 1;
	if (!isFinite(dpr) || dpr < 1) dpr = 1;
	return {
		reduced: reduced,
		auroraOff: auroraOff,
		ambientOff: ambientOff,
		coarse: coarse,
		hidden: hidden,
		fps: ambientOff ? 0 : (coarse ? 24 : 60),
		maxDpr: coarse ? 1 : Math.min(2, dpr),
		densityScale: ambientOff ? 0 : (coarse ? 0.4 : 1.0),
		allowTilt: !ambientOff && !coarse
	};
}

function bindMql(mql, fn) {
	if (!mql || !fn) return function() {};
	if (typeof mql.addEventListener === 'function') {
		mql.addEventListener('change', fn);
		return function() { mql.removeEventListener('change', fn); };
	}
	if (typeof mql.addListener === 'function') {
		mql.addListener(fn);
		return function() { if (typeof mql.removeListener === 'function') mql.removeListener(fn); };
	}
	return function() {};
}

function localObserve(el, onChange, opts) {
	var o = opts || {};
	var inView = true;
	var manualPaused = !!o.paused;
	var lowPower = !!o.lowPower;
	var destroyed = false;
	var lastKey = '';

	function buildState() {
		var p = localGetProfile();
		var active = inView && !p.hidden && !p.ambientOff && !manualPaused && !lowPower;
		return {
			active: active,
			inView: inView,
			hidden: p.hidden,
			reduced: p.reduced,
			auroraOff: p.auroraOff,
			ambientOff: p.ambientOff,
			coarse: p.coarse,
			manualPaused: manualPaused,
			lowPower: lowPower,
			fps: p.fps,
			maxDpr: p.maxDpr,
			densityScale: p.densityScale,
			allowTilt: p.allowTilt && !lowPower
		};
	}

	function emit(force) {
		if (destroyed) return;
		var st = buildState();
		var key = [
			st.active, st.inView, st.hidden, st.reduced, st.auroraOff,
			st.coarse, st.manualPaused, st.lowPower, st.fps, st.maxDpr
		].join('|');
		if (!force && key === lastKey) return;
		lastKey = key;
		if (typeof onChange === 'function') onChange(st);
	}

	var io = null;
	if (el && typeof IntersectionObserver === 'function') {
		try {
			io = new IntersectionObserver(function(entries) {
				if (destroyed || !entries || !entries.length) return;
				var entry = entries[entries.length - 1];
				inView = !!(entry && entry.isIntersecting);
				emit(false);
			}, { threshold: 0.02 });
			io.observe(el);
		} catch (e) {
			io = null;
			inView = true;
		}
	}

	var onVis = function() { emit(false); };
	if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function')
		document.addEventListener('visibilitychange', onVis);

	var unbindReduced = bindMql(safeMatchMedia('(prefers-reduced-motion: reduce)'), onVis);
	var unbindCoarse = bindMql(safeMatchMedia('(pointer: coarse)'), onVis);

	var rootMo = null;
	if (typeof document !== 'undefined' && document && document.documentElement && typeof MutationObserver === 'function') {
		try {
			rootMo = new MutationObserver(function() { emit(false); });
			rootMo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-aurora-motion'] });
		} catch (e) {
			rootMo = null;
		}
	}

	emit(true);

	return {
		setPaused: function(paused) {
			manualPaused = !!paused;
			emit(false);
		},
		setLowPower: function(lp) {
			lowPower = !!lp;
			emit(false);
		},
		getState: function() {
			return buildState();
		},
		destroy: function() {
			if (destroyed) return;
			destroyed = true;
			if (io) { try { io.disconnect(); } catch (e) {} io = null; }
			if (rootMo) { try { rootMo.disconnect(); } catch (e) {} rootMo = null; }
			if (typeof document !== 'undefined' && document && typeof document.removeEventListener === 'function')
				document.removeEventListener('visibilitychange', onVis);
			unbindReduced();
			unbindCoarse();
		}
	};
}

function localBindTilt(el, opts) {
	if (!el || typeof el.addEventListener !== 'function')
		return { setDisabled: function() {}, reset: function() {}, destroy: function() {} };
	if (el._zdTiltHandle && typeof el._zdTiltHandle.destroy === 'function')
		el._zdTiltHandle.destroy();
	var o = opts || {};
	var maxDeg = (o.maxDeg != null && isFinite(Number(o.maxDeg))) ? Number(o.maxDeg) : 3;
	var perspective = (o.perspective != null && isFinite(Number(o.perspective))) ? Number(o.perspective) : 900;
	var disabled = !!o.disabled;
	var destroyed = false;
	var rafId = 0;
	var pending = null;

	function cancelFrame() {
		if (rafId) {
			if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
			rafId = 0;
		}
		pending = null;
	}

	function reset() {
		cancelFrame();
		if (el.style) {
			el.style.transform = '';
			if (typeof el.style.removeProperty === 'function') {
				el.style.removeProperty('--zw-glare-x');
				el.style.removeProperty('--zw-glare-y');
			}
		}
		if (el.classList) el.classList.remove('zw-tilt-active');
	}

	function applyFrame() {
		rafId = 0;
		if (destroyed || !pending) return;
		if (disabled || !localGetProfile().allowTilt) {
			reset();
			return;
		}
		var p = pending;
		pending = null;
		if (el.style) {
			el.style.transform = 'perspective(' + perspective + 'px) rotateX(' + p.rx.toFixed(2) + 'deg) rotateY(' + p.ry.toFixed(2) + 'deg)';
			if (typeof el.style.setProperty === 'function') {
				el.style.setProperty('--zw-glare-x', p.gx.toFixed(1) + '%');
				el.style.setProperty('--zw-glare-y', p.gy.toFixed(1) + '%');
			}
		}
		if (el.classList) el.classList.add('zw-tilt-active');
	}

	function onMove(ev) {
		if (destroyed || disabled) return;
		if (ev && ev.pointerType === 'touch') return;
		if (!localGetProfile().allowTilt) {
			reset();
			return;
		}
		if (typeof el.getBoundingClientRect !== 'function') return;
		var rect = el.getBoundingClientRect();
		if (!rect || rect.width <= 0 || rect.height <= 0) return;
		var nx = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
		var ny = Math.max(-1, Math.min(1, ((ev.clientY - rect.top) / rect.height) * 2 - 1));
		pending = {
			rx: -ny * maxDeg,
			ry: nx * maxDeg,
			gx: (nx * 0.5 + 0.5) * 100,
			gy: (ny * 0.5 + 0.5) * 100
		};
		if (!rafId) {
			if (typeof requestAnimationFrame === 'function')
				rafId = requestAnimationFrame(applyFrame);
			else
				applyFrame();
		}
	}

	function onLeave() { reset(); }

	el.addEventListener('pointermove', onMove, { passive: true });
	el.addEventListener('pointerleave', onLeave);
	el.addEventListener('pointercancel', onLeave);

	var handle = {
		setDisabled: function(flag) {
			disabled = !!flag;
			if (disabled) reset();
		},
		reset: reset,
		destroy: function() {
			if (destroyed) return;
			destroyed = true;
			reset();
			el.removeEventListener('pointermove', onMove);
			el.removeEventListener('pointerleave', onLeave);
			el.removeEventListener('pointercancel', onLeave);
			if (el._zdTiltHandle === handle) delete el._zdTiltHandle;
		}
	};
	el._zdTiltHandle = handle;
	return handle;
}

function getProfile() {
	var gm = getGlobalMotion();
	return gm ? gm.getProfile() : localGetProfile();
}

function observe(el, onChange, opts) {
	var gm = getGlobalMotion();
	return gm ? gm.observe(el, onChange, opts) : localObserve(el, onChange, opts);
}

function bindTilt(el, opts) {
	var gm = getGlobalMotion();
	return gm ? gm.bindTilt(el, opts) : localBindTilt(el, opts);
}

/* ==================== Pure Fiber-Optic Curve & Beam Math ==================== */

function smoothCubicPoint(p0x, p0y, p1x, p1y, t, vertical) {
	var u = Math.max(0, Math.min(1, Number(t || 0)));
	var inv = 1 - u;
	var s = 3 * u * u - 2 * u * u * u;
	var ds = 6 * u * inv;
	var x, y, tx, ty;

	if (vertical) {
		var cy = (p0y + p1y) * 0.5;
		x = p0x + (p1x - p0x) * s;
		y = inv * inv * inv * p0y + 3 * inv * inv * u * cy + 3 * inv * u * u * cy + u * u * u * p1y;
		tx = (p1x - p0x) * ds;
		ty = 1.5 * (p1y - p0y) * (inv * inv + u * u);
	} else {
		var cx = (p0x + p1x) * 0.5;
		x = inv * inv * inv * p0x + 3 * inv * inv * u * cx + 3 * inv * u * u * cx + u * u * u * p1x;
		y = p0y + (p1y - p0y) * s;
		tx = 1.5 * (p1x - p0x) * (inv * inv + u * u);
		ty = (p1y - p0y) * ds;
	}

	var len = Math.sqrt(tx * tx + ty * ty);
	var nx = 0, ny = 1;
	if (len > 1e-6 && isFinite(len)) {
		nx = -ty / len;
		ny = tx / len;
	}
	return { x: x, y: y, nx: nx, ny: ny };
}

var LOG_MIN_BPS = Math.log10(2048);
var LOG_MAX_BPS = Math.log10(100 * 1048576);

function beamMetrics(bytesPerSec, profile) {
	var rate = Number(bytesPerSec || 0);
	if (!isFinite(rate) || rate < 2048)
		return { idle: true, width: 0, count: 0, speed: 0 };

	var frac = (Math.log10(rate) - LOG_MIN_BPS) / (LOG_MAX_BPS - LOG_MIN_BPS);
	if (frac < 0) frac = 0;
	if (frac > 1) frac = 1;

	var coarse = !!(profile && profile.coarse);
	var dScale = (profile && profile.densityScale != null)
		? Number(profile.densityScale)
		: (coarse ? 0.4 : 1.0);
	if (!isFinite(dScale) || dScale < 0) dScale = 0;

	var width = coarse ? (6 + frac * 8) : (8 + frac * 12);
	var baseCount = Math.round(14 + frac * 50);
	var count = dScale <= 0 ? 0 : Math.max(4, Math.round(baseCount * dScale));
	var speed = 48 + frac * 142;

	return {
		idle: false,
		width: Math.round(width * 10) / 10,
		count: count,
		speed: Math.round(speed * 10) / 10
	};
}

function stepSmoothRate(current, target, dtSec) {
	var cur = Number(current || 0);
	var tgt = Number(target || 0);
	if (!isFinite(cur)) cur = 0;
	if (!isFinite(tgt)) tgt = 0;
	var dt = Math.max(0, Math.min(0.05, Number(dtSec || 0)));
	var alpha = 1 - Math.exp(-dt * 4.5);
	var next = cur + (tgt - cur) * alpha;
	return Math.abs(tgt - next) < 1 ? tgt : next;
}

function sineEnvelopeAlpha(t) {
	var u = Math.max(0, Math.min(1, Number(t || 0)));
	return 0.25 + 0.75 * Math.sin(Math.PI * u);
}

return baseclass.extend({
	getProfile: getProfile,
	observe: observe,
	bindTilt: bindTilt,
	smoothCubicPoint: smoothCubicPoint,
	beamMetrics: beamMetrics,
	stepSmoothRate: stepSmoothRate,
	sineEnvelopeAlpha: sineEnvelopeAlpha
});
