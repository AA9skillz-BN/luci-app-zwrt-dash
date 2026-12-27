'use strict';
'require view';
'require rpc';
'require poll';
'require ui';
'require zwrt_dash.fmt as zfmt';
'require zwrt_dash.model as zmodel';
'require zwrt_dash.charts as zcharts';
'require zwrt_dash.topology as ztopo';
'require zwrt_dash.clients as zclients';
'require zwrt_dash.drawer as zdrawer';

/*
 * ZWRT Dashboard v2.0 — Multi-Device Live Network Path, CNC Digital Twin & Client Intelligence
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

var callSummary = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'summary',
	expect: {}
});

var callSetAlias = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'set_alias',
	params: [ 'mac', 'name', 'icon', 'ignore_signal_warn' ],
	expect: {}
});

var callSavePrefs = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'save_prefs',
	params: [ 'unit', 'compact_topo', 'low_power', 'chart_style' ],
	expect: {}
});

var callNetProbe = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'net_probe',
	expect: {}
});

var callWol = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'wol',
	params: [ 'mac', 'iface' ],
	expect: {}
});

var callKickClient = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'kick_client',
	params: [ 'mac', 'iface' ],
	expect: {}
});

var callBlockClient = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'block_client',
	params: [ 'mac', 'block' ],
	expect: {}
});

var callIpCheck = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'ip_check',
	expect: {}
});

var callWifiQuickGet = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'wifi_quick_get',
	expect: {}
});

var callWifiQuickSet = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'wifi_quick_set',
	params: [ 'section', 'ssid', 'key', 'hidden', 'disabled' ],
	expect: {}
});

var callLedStatus = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'led_status',
	expect: {}
});

var callLedSet = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'led_set',
	params: [ 'enabled', 'start_time', 'end_time', 'manual_override' ],
	expect: {}
});

var callUplinkAction = rpc.declare({
	object: 'luci.zwrt_dash',
	method: 'uplink_action',
	params: [ 'action' ],
	expect: {}
});

var PREF_STORAGE_KEY = 'zwrt.dash.prefs.v2';
var SNAP_STORAGE_KEY = 'zwrt.dash.snapshot.v2';
var SNAP_TTL_MS = 180000;

function loadLocalPrefs() {
	try {
		var raw = (typeof window !== 'undefined' && window.localStorage) && window.localStorage.getItem(PREF_STORAGE_KEY);
		if (raw) return JSON.parse(raw);
	} catch (e) {}
	return null;
}

function saveLocalPrefs(p) {
	try {
		if (typeof window !== 'undefined' && window.localStorage)
			window.localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify(p));
	} catch (e) {}
}

function loadCachedSummary() {
	if (typeof sessionStorage === 'undefined')
		return null;
	try {
		var raw = sessionStorage.getItem(SNAP_STORAGE_KEY);
		if (!raw) return null;
		var obj = JSON.parse(raw);
		if (!obj || !obj.ts || (Date.now() - obj.ts) > SNAP_TTL_MS || !obj.data || !obj.data.system)
			return null;
		return obj.data;
	} catch (e) {
		return null;
	}
}

function saveCachedSummary(data) {
	if (typeof sessionStorage === 'undefined' || !data || !data.system)
		return;
	try {
		sessionStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify({ ts: Date.now(), data: data }));
	} catch (e) {}
}

function kpiIconSvg(kind) {
	var paths = {
		uplink: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 10h8M8 14h5"/>',
		cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
		mem: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 10v4M11 10v4M15 10v4"/>',
		thermal: '<path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0z"/>',
		wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/>',
		signal: '<path d="M4 18h2M9 14v4M14 10v8M19 6v12"/>',
		storage: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>'
	};
	return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[kind] || paths.uplink) + '</svg>';
}

function utf8ByteLength(str) {
	var s = String(str || '');
	if (typeof TextEncoder !== 'undefined')
		return new TextEncoder().encode(s).length;
	return unescape(encodeURIComponent(s)).length;
}

return view.extend({
	load: function() {
		var cached = loadCachedSummary();
		if (cached) {
			return Promise.resolve({ _fromCache: true, data: cached });
		}
		return callSummary().then(function(res) {
			if (res && res.system) saveCachedSummary(res);
			return { _fromCache: false, data: res || {} };
		}).catch(function() {
			return { _fromCache: false, data: {} };
		});
	},

	render: function(loaded) {
		var fromCache = !!(loaded && loaded._fromCache);
		var initial = (loaded && loaded._fromCache !== undefined) ? (loaded.data || {}) : (loaded || {});
		if (!document.getElementById('zwrt-dash-css')) {
			var link = document.createElement('link');
			link.id = 'zwrt-dash-css';
			link.rel = 'stylesheet';
			link.href = L.resource('view/zwrt-dash/overview.css') + '?v=2.8.0';
			document.head.appendChild(link);
		}

		var imgUrl = L.resource('view/zwrt-dash/ap3000m-model.png');
		var store = zmodel.createStore();
		var serverPrefs = (initial && initial.prefs) || {};
		var localPrefs = loadLocalPrefs() || {};
		var prefs = {
			unit: serverPrefs.unit || localPrefs.unit || 'bits',
			compact_topo: serverPrefs.compact_topo != null ? !!serverPrefs.compact_topo : !!localPrefs.compact_topo,
			low_power: serverPrefs.low_power != null ? !!serverPrefs.low_power : !!localPrefs.low_power,
			chart_style: serverPrefs.chart_style || localPrefs.chart_style || 'area'
		};

		var root = E('div', { 'class': 'dt-page zd-page' });
		root.innerHTML = '' +
			'<header class="zd-hero">' +
			'<div class="zd-hero-left">' +
			'<div class="zd-orb is-ok" data-zd="orb"><span class="zd-orb-core"></span></div>' +
			'<div class="zd-hero-copy">' +
			'<h2 class="zd-hero-title" data-zd="headline">正在加载遥测…</h2>' +
			'<div class="zd-hero-sub" data-zd="subtitle">ZWRT 硬件仪表盘 v2.8</div>' +
			'</div>' +
			'</div>' +
			'<div class="zd-hero-controls">' +
			'<span class="zd-live-pill" data-zd="live-pill"><i class="zd-live-dot"></i><span>实时刷新</span></span>' +
			'<button type="button" class="zd-ctrl-btn" data-act="net-probe" title="手动一键检测网关、国内 DNS 与国际出口延迟">延迟体检</button>' +
			'<button type="button" class="zd-ctrl-btn" data-act="ip-check" title="按需一键检测国内直连与国际/代理出口 IP 分流状态">出口分流</button>' +
			'<button type="button" class="zd-ctrl-btn" data-act="led-sched" title="夜间 LED 定时熄灯与手动开关">夜间熄灯</button>' +
			'<div class="zd-seg-ctrl" role="group" aria-label="速率单位">' +
			'<button type="button" data-act="unit" data-val="bits">bps</button>' +
			'<button type="button" data-act="unit" data-val="bytes">B/s</button>' +
			'</div>' +
			'<button type="button" class="zd-ctrl-btn" data-act="low-power" title="关闭流光动效并降低轮询频率">节能模式</button>' +
			'</div>' +
			'</header>' +

			'<section class="zd-probe-bar" data-zd="probe-bar" style="display:none"></section>' +

			'<section class="zd-kpi-strip" data-zd="kpi-strip"></section>' +

			'<section class="zd-panel zd-topo-panel">' +
			'<div class="zd-card-head">' +
			'<div class="zd-card-title-grp">' +
			'<span class="zd-card-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></span>' +
			'<h3>实时网络拓扑</h3>' +
			'<span class="zd-head-hint" data-zd="topo-hint">点击任意节点展开侧滑详情抽屉</span>' +
			'</div>' +
			'<div class="zd-head-actions">' +
			'<button type="button" class="zd-ctrl-btn" data-act="compact-topo">紧凑拓扑</button>' +
			'</div>' +
			'</div>' +
			'<div class="zd-topo-host" data-zd="topo-host"></div>' +
			'</section>' +

			'<section class="zd-quick-eco" data-zd="quick-eco"></section>' +

			'<section class="zd-bento-mid">' +
			'<div class="zd-panel zd-chart-panel">' +
			'<div class="zd-card-head">' +
			'<div class="zd-card-title-grp">' +
			'<span class="zd-card-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></span>' +
			'<h3>吞吐量趋势</h3>' +
			'<span class="zd-head-hint">近 5 分钟 · 悬停查看精确时刻</span>' +
			'</div>' +
			'<div class="zd-head-actions">' +
			'<span class="zd-legend"><i class="zd-leg-dl"></i>下载</span>' +
			'<span class="zd-legend"><i class="zd-leg-ul"></i>上传</span>' +
			'<div class="zd-seg-ctrl" role="group" aria-label="图表样式">' +
			'<button type="button" data-act="chart-style" data-val="area">曲线</button>' +
			'<button type="button" data-act="chart-style" data-val="bar">柱状</button>' +
			'</div>' +
			'</div>' +
			'</div>' +
			'<div class="zd-lanes-host" data-zd="lanes-host"></div>' +
			'<div class="zd-quality-host" data-zd="quality-host"></div>' +
			'</div>' +

			'<div class="zd-mid-right" data-zd="mid-right"></div>' +
			'</section>' +

			'<section class="zd-bento-insights" data-zd="insights-row">' +
			'<article class="zd-panel zd-radar-panel" data-zd="radar-panel">' +
			'<div class="zd-radar-host" data-zd="radar-host"></div>' +
			'</article>' +
			'<article class="zd-panel zd-ct-panel" data-zd="conntrack-panel">' +
			'<div class="zd-ct-host" data-zd="conntrack-host"></div>' +
			'</article>' +
			'</section>' +

			'<section class="zd-panel zd-clients-panel" data-zd="clients-host"></section>';

		var latestData = null;
		var latestDerived = null;
		var pollTick = 0;
		var pollInFlight = false;
		var radarBand = 'all';
		var radarBusy = false;
		var radarDirty = false;
		var qualityBusy = false;
		var qualityDirty = false;
		var lanesBusy = false;
		var lanesDirty = false;

		var drawer = zdrawer.createDrawer(root, {
			onSaveAlias: function(payload) {
				return callSetAlias(payload.mac, payload.name, payload.icon, payload.ignore_signal_warn).then(function(res) {
					if (!res || !res.ok)
						return Promise.reject(new Error((res && res.error) || 'save_failed'));
					return callSummary().then(function(fresh) {
						if (fresh && fresh.system) applyData(fresh);
					});
				});
			},
			onWol: function(mac) {
				return callWol(mac, 'br-lan');
			},
			onKickClient: function(mac, iface) {
				return callKickClient(mac, iface).then(function(res) {
					if (res && res.ok) {
						setTimeout(function() {
							callSummary().then(function(fresh) {
								if (fresh && fresh.system) applyData(fresh);
							}).catch(function() {});
						}, 800);
					}
					return res;
				});
			},
			onBlockClient: function(mac, block) {
				return callBlockClient(mac, block).then(function(res) {
					if (res && res.ok) {
						callSummary().then(function(fresh) {
							if (fresh && fresh.system) applyData(fresh);
						}).catch(function() {});
					}
					return res;
				});
			}
		});

		var clientTable = zclients.createClientTable(root.querySelector('[data-zd="clients-host"]'), {
			onSelectClient: function(mac) {
				if (latestData && latestDerived) {
					drawer.open('client', mac, latestData, latestDerived, { unit: prefs.unit, imgUrl: imgUrl });
				}
			}
		});

		function syncControlStates() {
			var unitBtns = root.querySelectorAll('[data-act="unit"]');
			for (var i = 0; i < unitBtns.length; i++)
				unitBtns[i].classList.toggle('is-active', unitBtns[i].getAttribute('data-val') === prefs.unit);

			var csBtns = root.querySelectorAll('[data-act="chart-style"]');
			for (var j = 0; j < csBtns.length; j++)
				csBtns[j].classList.toggle('is-active', csBtns[j].getAttribute('data-val') === prefs.chart_style);

			var lpBtn = root.querySelector('[data-act="low-power"]');
			if (lpBtn) lpBtn.classList.toggle('is-active', prefs.low_power);

			var cpBtn = root.querySelector('[data-act="compact-topo"]');
			if (cpBtn) cpBtn.classList.toggle('is-active', prefs.compact_topo);

			root.classList.toggle('is-lowpower', prefs.low_power);
		}

		function persistPrefs() {
			saveLocalPrefs(prefs);
			callSavePrefs(prefs.unit, prefs.compact_topo, prefs.low_power, prefs.chart_style).catch(function() {});
		}

		function renderKpiStrip(data, derived) {
			var strip = root.querySelector('[data-zd="kpi-strip"]');
			if (!strip) return;
			var health = derived.health;
			var sys = data.system || {};
			var mem = sys.mem || {};
			var disk = sys.disk || {};
			var th = data.thermal || {};
			var fm = data.fm350 || {};
			var wn = data.wan || {};
			var up = data.uplink || wn;
			var sv = data.services || {};
			var radios = (data.wifi && data.wifi.radios) || [];
			var caps = data.capabilities || {};

			var html = '';
			for (var i = 0; i < health.cards.length; i++) {
				var c = health.cards[i];
				var primary = '--', secondary = '', bottomViz = '';

				if (c.id === 'uplink') {
					var upOnline = (up.primary === 'fm350') ? !!fm.active : !!wn.up;
					primary = upOnline ? ('↓ ' + zfmt.fmtRate(derived.uplinkRate.rx, prefs.unit)) : '链路断开';
					var linkDetail = up.primary === 'fm350'
						? ([ fm.band, fm.rsrp != null ? (fm.rsrp + ' dBm') : '' ].filter(Boolean).join(' · ') || '5G 蜂窝')
						: ((wn.iface || 'wan').toUpperCase() + (wn.proto ? ' · ' + wn.proto.toUpperCase() : ''));
					secondary = '↑ ' + zfmt.fmtRate(derived.uplinkRate.tx, prefs.unit) + ' · ' + linkDetail;
					bottomViz = zcharts.renderKpiSparkline(derived.uplinkHist.rx, c.state === 'ok' ? 'var(--zd-dl)' : 'var(--zd-warn)');
				} else if (c.id === 'cpu') {
					primary = derived.cpuPct + '%';
					secondary = '负载 ' + ((sys.load && sys.load[0]) || '0.00') + ' · ' + ((sys.cpu && sys.cpu.cores) || 1) + ' 核';
					bottomViz = zcharts.renderKpiSparkline(derived.cpuHist, 'var(--zd-ul)', 100);
				} else if (c.id === 'mem') {
					var availPct = Math.max(0, 100 - Number(mem.used_pct || 0));
					primary = availPct + '% 可用';
					secondary = zfmt.fmtBytes((mem.avail_kb || 0) * 1024) + ' / ' + zfmt.fmtBytes((mem.total_kb || 0) * 1024);
					var tot = Math.max(1, Number(mem.total_kb || 1));
					var usedP = Math.min(100, Math.round(((mem.used_kb || 0) / tot) * 100));
					var cacheP = Math.min(100 - usedP, Math.round((((mem.cached_kb || 0) + (mem.buffers_kb || 0)) / tot) * 100));
					bottomViz = '<div class="zd-kpi-bar"><i class="is-accent" style="width:' + usedP + '%"></i><i class="is-soft" style="width:' + cacheP + '%"></i></div>';
				} else if (c.id === 'thermal') {
					var hot = derived.hotZone;
					primary = hot ? (hot.c.toFixed(1) + ' °C') : (th.fan_pct != null ? ('风扇 ' + th.fan_pct + '%') : '--');
					secondary = [
						hot ? hot.label : '',
						th.has_fan && th.fan_pct != null ? ('PWM ' + th.fan_pct + '% · ' + (th.fan_mode_cn || '智能')) : ''
					].filter(Boolean).join(' · ') || '温度正常';
					var tPct = hot ? Math.min(100, Math.max(8, Math.round((hot.c / 95) * 100))) : 20;
					var tCls = c.state === 'bad' ? 'is-bad' : (c.state === 'warn' ? 'is-warn' : 'is-cyan');
					bottomViz = '<div class="zd-kpi-bar"><i class="' + tCls + '" style="width:' + tPct + '%"></i></div>';
				} else if (c.id === 'wifi') {
					var upR = radios.filter(function(r) { return r.up; }).length;
					var ssidTot = 0;
					for (var r = 0; r < radios.length; r++) ssidTot += (radios[r].ifaces || []).length;
					primary = upR + ' 射频在线';
					secondary = ssidTot + ' 个 SSID · ' + (data.wifi && data.wifi.stations || 0) + ' 台无线终端';
					bottomViz = '<div class="zd-kpi-bar"><i class="is-ok" style="width:' + (radios.length ? Math.round((upR / radios.length) * 100) : 0) + '%"></i></div>';
				} else if (c.id === 'signal') {
					if (c.weakCount > 0) {
						primary = c.weakCount + ' 台信号弱';
						secondary = c.weakest ? (c.weakest._id.name + ' · ' + c.weakest.signal_dbm + ' dBm') : '点击筛选弱信号设备';
					} else if (c.weakest) {
						primary = c.weakest.signal_dbm + ' dBm';
						secondary = '最弱终端 (共 ' + c.wifiCount + ' 台无线)';
					} else {
						primary = '全部优良';
						secondary = c.wifiCount ? (c.wifiCount + ' 台无线终端') : '当前无无线终端';
					}
					var b = c.buckets || { ok: 0, good: 0, fair: 0, weak: 0 };
					var sum = Math.max(1, b.ok + b.good + b.fair + b.weak);
					bottomViz = '<div class="zd-kpi-bar">' +
						'<i class="is-ok" style="width:' + ((b.ok + b.good) / sum * 100).toFixed(1) + '%"></i>' +
						'<i class="is-warn" style="width:' + (b.fair / sum * 100).toFixed(1) + '%"></i>' +
						'<i class="is-bad" style="width:' + (b.weak / sum * 100).toFixed(1) + '%"></i>' +
						'</div>';
				} else if (c.id === 'storage') {
					primary = (disk.used_pct || 0) + '% 已用';
					secondary = zfmt.fmtBytes((disk.avail_kb || 0) * 1024) + ' 可用 · ' + (caps.turboacc ? zfmt.fmtFastpath(sv) : (disk.mount || '/'));
					var dCls = c.state === 'bad' ? 'is-bad' : (c.state === 'warn' ? 'is-warn' : 'is-ok');
					bottomViz = '<div class="zd-kpi-bar"><i class="' + dCls + '" style="width:' + Math.min(100, Number(disk.used_pct || 0)) + '%"></i></div>';
				}

				html += '' +
					'<button type="button" class="zd-kpi-card is-' + c.state + '" data-kpi-idx="' + i + '">' +
					'<div class="zd-kpi-top">' +
					'<span class="zd-kpi-lbl">' + zfmt.escHtml(c.title) + '</span>' +
					'<span class="zd-kpi-ico">' + kpiIconSvg(c.kind) + '</span>' +
					'</div>' +
					'<div class="zd-kpi-val">' + zfmt.escHtml(primary) + '</div>' +
					'<div class="zd-kpi-sub">' + zfmt.escHtml(secondary) + '</div>' +
					'<div class="zd-kpi-foot">' + bottomViz + '</div>' +
					'</button>';
			}
			strip.innerHTML = html;

			var kpiBtns = strip.querySelectorAll('[data-kpi-idx]');
			for (var k = 0; k < kpiBtns.length; k++) {
				kpiBtns[k].addEventListener('click', function() {
					var idx = Number(this.getAttribute('data-kpi-idx'));
					var card = health.cards[idx];
					if (!card || !card.action) return;
					if (card.action.type === 'drawer') {
						drawer.open(card.action.kind, '', latestData, latestDerived, { unit: prefs.unit, imgUrl: imgUrl });
					} else if (card.action.type === 'filter') {
						clientTable.setFilter(card.action.filter, '');
						var clHost = root.querySelector('[data-zd="clients-host"]');
						if (clHost) clHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
					} else if (card.action.type === 'scroll') {
						var clHost2 = root.querySelector('[data-zd="clients-host"]');
						if (clHost2) clHost2.scrollIntoView({ behavior: 'smooth', block: 'start' });
					} else if (card.action.type === 'link' && card.action.path) {
						window.location.href = L.url(card.action.path);
					}
				});
			}
		}

		function renderMidRight(data, derived) {
			var host = root.querySelector('[data-zd="mid-right"]');
			if (!host) return;
			var caps = data.capabilities || {};
			var fm = data.fm350 || {};
			var th = data.thermal || {};
			var sv = data.services || {};
			var radios = (data.wifi && data.wifi.radios) || [];
			var clients = derived.clients || [];

			var html = '';

			// 1. Rich Wi-Fi Radio Spectrum Cards (up to 2 side-by-side)
			if (radios.length > 0) {
				html += '<div class="zd-radio-grid">';
				for (var i = 0; i < radios.length; i++) {
					var r = radios[i];
					var rRate = derived.radioRate[r.device] || { rx: 0, tx: 0 };
					var rHist = derived.radioHist[r.device] || { rx: [], tx: [] };
					var onRadio = clients.filter(function(c) { return c.type === 'wifi' && c.radio === r.device; });
					var insight = zmodel.computeRadioInsight(r, clients, rRate.rx, derived.totalWifiDown);
					var bandTone = r.band_key === '5g' ? '5g' : (r.band_key === '6g' ? '6g' : '2g');
					var accentVar = r.band_key === '5g' ? 'var(--zd-accent-2)' : (r.band_key === '6g' ? 'var(--zd-ul)' : 'var(--zd-accent)');

					// Collect up to 5 device icons on this radio
					var devIcons = '';
					for (var d = 0; d < Math.min(5, onRadio.length); d++) {
						devIcons += '<span class="zd-rcard-devico" title="' + zfmt.escHtml(onRadio[d]._id.name) + '">' + zfmt.deviceIconSvg(onRadio[d]._icon) + '</span>';
					}
					if (onRadio.length > 5)
						devIcons += '<span class="zd-rcard-devmore">+' + (onRadio.length - 5) + '</span>';

					html += '' +
						'<article class="zd-panel zd-radio-card is-' + bandTone + '">' +
						'<div class="zd-rcard-head" data-inspect="radio" data-inspect-id="' + zfmt.escHtml(r.device) + '">' +
						'<div class="zd-rcard-tags">' +
						'<span class="zd-band-pill zd-band-' + bandTone + '">' + zfmt.escHtml(r.band) + '</span>' +
						'<span class="zd-rcard-gen">' + zfmt.escHtml(r.generation || 'Wi-Fi') + '</span>' +
						'</div>' +
						'<span class="zd-rcard-st ' + (r.up ? 'is-up' : 'is-down') + '"><i></i>' + (r.disabled ? '已关闭' : (r.up ? '运行中' : '离线')) + ' ›</span>' +
						'</div>' +
						'<div class="zd-rcard-ch">' +
						'<strong>' + (r.channel ? ('Ch ' + r.channel) : '自动') + '</strong>' +
						'<span>' + r.width_mhz + ' MHz</span>' +
						'</div>' +
						zcharts.renderSpectrumBar(r) +
						'<div class="zd-rcard-metrics">' +
						'<div><label>在线终端</label><b>' + onRadio.length + '</b></div>' +
						'<div><label>发射功率</label><b>' + (r.txpower_dbm != null ? (r.txpower_dbm + ' dBm') : '--') + '</b></div>' +
						'<div><label>底噪</label><b>' + (r.noise_dbm != null ? (r.noise_dbm + ' dBm') : '--') + '</b></div>' +
						'</div>' +
						'<div class="zd-rcard-spark">' +
						'<div class="zd-rcard-rates"><span>↓ ' + zfmt.escHtml(zfmt.fmtRate(rRate.rx, prefs.unit)) + '</span><span>↑ ' + zfmt.escHtml(zfmt.fmtRate(rRate.tx, prefs.unit)) + '</span></div>' +
						zcharts.renderMiniRateSparkline(rHist.rx, rHist.tx, prefs.unit, accentVar) +
						'</div>' +
						'<div class="zd-insight is-' + insight.tone + '"><span class="zd-insight-i">i</span><span>' + zfmt.escHtml(insight.text) + '</span></div>' +
						'<div class="zd-rcard-foot">' +
						'<div class="zd-rcard-devs">' + (devIcons || '<span class="zd-muted-tiny">暂无设备</span>') + '</div>' +
						'<div class="zd-rcard-factions">' +
						'<button type="button" class="zd-qbtn-inline" data-quick-wifi="' + zfmt.escHtml(r.device) + '">快捷改密</button>' +
						'<a class="zd-foot-link" href="' + L.url('admin/network/wireless') + '">射频设置 ›</a>' +
						'</div>' +
						'</div>' +
						'</article>';
				}
				html += '</div>';
			}

			// 2. ZWRT 5G NR + Ecosystem Bento Strip
			html += '<div class="zd-eco-grid ' + (caps.modem ? 'has-modem' : 'no-modem') + '">';

			if (caps.modem) {
				var rsrpPct = fm.rsrp != null ? Math.max(6, Math.min(100, Math.round(((Number(fm.rsrp) + 125) / 55) * 100))) : 0;
				var sinrPct = fm.sinr != null ? Math.max(6, Math.min(100, Math.round(((Number(fm.sinr) + 5) / 35) * 100))) : 0;
				var rsrqPct = fm.rsrq != null ? Math.max(6, Math.min(100, Math.round(((Number(fm.rsrq) + 20) / 17) * 100))) : 0;
				html += '' +
					'<article class="zd-panel zd-5g-card">' +
					'<div class="zd-card-head">' +
					'<div class="zd-card-title-grp">' +
					'<span class="zd-band-pill zd-band-5g">' + zfmt.escHtml(fm.rat || '5G NR') + '</span>' +
					'<h3>' + zfmt.escHtml(fm.operator || 'FM350-GL 蜂窝') + '</h3>' +
					'</div>' +
					'<button type="button" class="zd-link-btn" data-inspect="uplink_5g">详情 ›</button>' +
					'</div>' +
					'<div class="zd-5g-band">' +
					'<span>' + zfmt.escHtml([ fm.band || '频段待测', fm.bandwidth, fm.overall_grade ].filter(Boolean).join(' · ')) + '</span>' +
					'<span class="zd-5g-temp">' + (fm.modem_c != null ? (Number(fm.modem_c).toFixed(1) + ' °C') : '') + '</span>' +
					'</div>' +
					'<div class="zd-rf-meters">' +
					'<div class="zd-rf-m"><div><span>RSRP</span><b>' + (fm.rsrp != null ? fm.rsrp + ' dBm' : '--') + '</b></div><div class="zd-rf-bar"><i style="width:' + rsrpPct + '%"></i></div></div>' +
					'<div class="zd-rf-m"><div><span>SINR</span><b>' + (fm.sinr != null ? fm.sinr + ' dB' : '--') + '</b></div><div class="zd-rf-bar is-ok"><i style="width:' + sinrPct + '%"></i></div></div>' +
					'<div class="zd-rf-m"><div><span>RSRQ</span><b>' + (fm.rsrq != null ? fm.rsrq + ' dB' : '--') + '</b></div><div class="zd-rf-bar is-ul"><i style="width:' + rsrqPct + '%"></i></div></div>' +
					'</div>' +
					'<div class="zd-rcard-foot">' +
					'<span class="zd-muted-tiny">USB ' + zfmt.escHtml(fm.usb_speed ? (fm.usb_speed + 'M') : '--') + (fm.ipv4 ? (' · ' + fm.ipv4) : '') + '</span>' +
					'<div class="zd-rcard-factions">' +
					'<button type="button" class="zd-qbtn-inline" data-quick-5g="redial">一键重拨</button>' +
					'<a class="zd-foot-link" href="' + L.url('admin/modem/fm350/overview') + '">5G 设置 ›</a>' +
					'</div>' +
					'</div>' +
					'</article>';
			}

			// ZWRT Ecosystem & Acceleration Quick-Glance Card
			var ecoRows = [];
			if (caps.turboacc) {
				var fpOn = sv.fastpath && sv.fastpath !== 'disabled';
				ecoRows.push({
					label: 'TurboACC 加速',
					val: zfmt.fmtFastpath(sv) + ' · ' + String(sv.tcpcca || 'cubic').toUpperCase(),
					tone: fpOn ? 'ok' : 'muted',
					href: L.url(caps.turboacc_path)
				});
			}
			if (caps.fan) {
				ecoRows.push({
					label: '温控风扇',
					val: (th.fan_pct != null ? ('PWM ' + th.fan_pct + '%') : '--') + ' · ' + (th.fan_mode_cn || '智能') + (th.fan_rpm != null ? (' · ' + th.fan_rpm + ' RPM') : ''),
					tone: th.fan_daemon ? 'ok' : 'warn',
					href: L.url(caps.fan_path)
				});
			}
			if (caps.openclash) {
				ecoRows.push({
					label: 'OpenClash 内核',
					val: sv.openclash ? '运行中' : '未运行',
					tone: sv.openclash ? 'ok' : 'muted',
					href: L.url('admin/services/openclash')
				});
			}
			if (caps.openbox) {
				ecoRows.push({
					label: 'Open-Box',
					val: sv.openbox ? (sv.openbox_tun ? '运行中 · TUN' : '运行中') : '未运行',
					tone: sv.openbox ? 'ok' : 'muted',
					href: L.url('admin/services/openbox')
				});
			}
			if (caps.behav) {
				ecoRows.push({
					label: '终端限速与管控',
					val: 'HTB 限速 · 时段与配额',
					tone: 'info',
					href: L.url('admin/network/zwrt-behav')
				});
			}
			if (caps.pbr) {
				ecoRows.push({
					label: '策略路由分流',
					val: '多上行 fwmark · 域名分流',
					tone: 'info',
					href: L.url('admin/network/zwrt-pbr')
				});
			}
			if (caps.files) {
				ecoRows.push({
					label: '文件与共享',
					val: '流式传输 · ksmbd SMB3',
					tone: 'info',
					href: L.url('admin/system/zwrt-files')
				});
			}
			if (caps.ai) {
				ecoRows.push({
					label: 'AI 运维诊断',
					val: '零常驻脱敏诊断抽屉',
					tone: 'info',
					href: L.url('admin/system/zwrt-ai')
				});
			}
			if (caps.store) {
				var stInfo = data.store || {};
				var stCnt = Number(stInfo.hot_updates || 0);
				ecoRows.push({
					label: 'ZWRT 商店',
					val: stCnt > 0 ? ('+' + stCnt + ' 组件可更新') : '软件市场 · 12 组件热更',
					tone: stCnt > 0 ? 'warn' : 'info',
					href: stCnt > 0 ? (L.url('admin/zwrt-store') + '#hot') : L.url('admin/zwrt-store')
				});
			}
			if (caps.fix) {
				var fxInfo = data.fix || {};
				var fxCrit = Number(fxInfo.critical_count || 0);
				var fxPend = Number(fxInfo.pending_count || 0);
				ecoRows.push({
					label: '补丁与修复',
					val: fxCrit > 0 ? ('⚠ ' + fxCrit + ' 个高危待修') : (fxPend > 0 ? (fxPend + ' 个待修补丁') : '原子热补丁 · 离线自愈'),
					tone: fxCrit > 0 ? 'bad' : (fxPend > 0 ? 'warn' : 'ok'),
					href: L.url('admin/system/zwrt-fix')
				});
			}
			if (data.wizard && data.wizard.installed) {
				var wzInfo = data.wizard;
				var roleMap = { main: '主路由', bypass: '旁路由', ap: '纯无线 AP' };
				ecoRows.push({
					label: '快速设置向导',
					val: wzInfo.completed ? ('已完成 · ' + (roleMap[wzInfo.role] || wzInfo.role || '已配置')) : '未完成向导 · 点击配置',
					tone: wzInfo.completed ? 'ok' : 'warn',
					href: L.url('admin/system/zwrt-wizard')
				});
			}
			if (caps.ota) {
				var otaInfo = data.ota || {};
				var otaVal = otaInfo.firmware_update
					? ('发现新版本' + (otaInfo.latest ? (' ' + otaInfo.latest) : ' · 点击升级'))
					: (otaInfo.latest ? ('已是最新 · ' + otaInfo.latest) : '整机固件检查与一键升级');
				ecoRows.push({
					label: '在线 OTA 升级',
					val: otaVal,
					tone: otaInfo.firmware_update ? 'warn' : 'info',
					href: L.url(caps.ota_path)
				});
			}

			var ecoHtml = '';
			for (var e = 0; e < ecoRows.length; e++) {
				var er = ecoRows[e];
				ecoHtml += '<a class="zd-eco-row" href="' + er.href + '">' +
					'<span class="zd-eco-k"><i class="zd-edot is-' + er.tone + '"></i>' + zfmt.escHtml(er.label) + '</span>' +
					'<span class="zd-eco-v">' + zfmt.escHtml(er.val) + ' ›</span>' +
					'</a>';
			}

			html += '' +
				'<article class="zd-panel zd-eco-card">' +
				'<div class="zd-card-head">' +
				'<div class="zd-card-title-grp"><h3>ZWRT 生态与服务</h3></div>' +
				'<button type="button" class="zd-link-btn" data-inspect="device">硬件明细 ›</button>' +
				'</div>' +
				'<div class="zd-eco-list">' + (ecoHtml || '<div class="zd-muted-note">核心系统运行中</div>') + '</div>' +
				'</article>';

			html += '</div>'; // end eco-grid
			host.innerHTML = html;

			var inspBtns = host.querySelectorAll('[data-inspect]');
			for (var b = 0; b < inspBtns.length; b++) {
				inspBtns[b].addEventListener('click', function() {
					var kind = this.getAttribute('data-inspect');
					var id = this.getAttribute('data-inspect-id') || '';
					drawer.open(kind, id, latestData, latestDerived, { unit: prefs.unit, imgUrl: imgUrl });
				});
			}

			var qwBtns = host.querySelectorAll('[data-quick-wifi]');
			for (var w = 0; w < qwBtns.length; w++) {
				qwBtns[w].addEventListener('click', function(ev) {
					ev.stopPropagation();
					openWifiQuickModal(this.getAttribute('data-quick-wifi') || '');
				});
			}

			var q5Btn = host.querySelector('[data-quick-5g="redial"]');
			if (q5Btn) {
				q5Btn.addEventListener('click', function(ev) {
					ev.stopPropagation();
					trigger5gRedial(this);
				});
			}
		}

		function trigger5gRedial(btn) {
			if (btn) {
				if (btn.disabled) return;
				btn.disabled = true;
				btn.textContent = '重拨中…';
			}
			callUplinkAction('fm350_redial').then(function(res) {
				if (btn) {
					btn.disabled = false;
					btn.textContent = '一键重拨';
				}
				if (window.zwToast)
					window.zwToast((res && res.ok) ? '已触发 5G 模组重新拨号' : '重拨触发失败', (res && res.ok) ? 'ok' : 'error');
			}).catch(function() {
				if (btn) {
					btn.disabled = false;
					btn.textContent = '一键重拨';
				}
				if (window.zwToast)
					window.zwToast('5G 重拨 RPC 调用失败', 'error');
			});
		}

		function openWifiQuickModal(targetDevice) {
			callWifiQuickGet().then(function(res) {
				var list = (res && res.ifaces) || [];
				var filtered = targetDevice ? list.filter(function(x) { return x.device === targetDevice; }) : list;
				var active = filtered[0] || list[0];
				if (!active) {
					ui.showModal('Wi-Fi 快捷设置', [
						E('p', {}, '未检测到可编辑的无线 AP 接口。'),
						E('div', { 'class': 'right' }, [ E('button', { 'class': 'btn', 'click': ui.hideModal }, '关闭') ])
					]);
					return;
				}
				var cur = active;
				var selEl = E('select', { 'class': 'cbi-input-select' }, list.map(function(item) {
					return E('option', { 'value': item.section, 'selected': item.section === cur.section ? 'selected' : null },
						item.band + ' · ' + (item.ssid || item.section));
				}));
				var ssidInp = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'maxlength': '32', 'value': cur.ssid || '', 'placeholder': '输入新的 Wi-Fi 名称' });
				var keyInp = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'maxlength': '63', 'autocomplete': 'new-password', 'placeholder': cur.has_key ? '留空保持原密码不变（8–63 位）' : '输入新密码（8–63 位，留空则不设密码）' });
				var hiddenCb = E('input', { 'type': 'checkbox', 'checked': cur.hidden ? 'checked' : null });
				var enabledCb = E('input', { 'type': 'checkbox', 'checked': !cur.disabled ? 'checked' : null });
				var msgEl = E('div', { 'class': 'zd-qmodal-msg' }, '');

				selEl.addEventListener('change', function() {
					var found = list.filter(function(x) { return x.section === selEl.value; })[0];
					if (!found) return;
					cur = found;
					ssidInp.value = cur.ssid || '';
					keyInp.value = '';
					keyInp.placeholder = cur.has_key ? '留空保持原密码不变（8–63 位）' : '输入新密码（8–63 位）';
					hiddenCb.checked = !!cur.hidden;
					enabledCb.checked = !cur.disabled;
					msgEl.textContent = '';
				});

				var saveBtn = E('button', {
					'type': 'button',
					'class': 'btn cbi-button cbi-button-apply',
					'click': function() {
						var ssid = (ssidInp.value || '').trim();
						var ssidBytes = utf8ByteLength(ssid);
						var key = keyInp.value || '';
						if (!ssid || ssidBytes > 32) {
							msgEl.textContent = 'Wi-Fi 名称长度需为 1–32 字节（中文每字占 3 字节，当前 ' + ssidBytes + ' 字节）';
							return;
						}
						if (key.length > 0 && (key.length < 8 || key.length > 63)) {
							msgEl.textContent = '新密码长度需为 8–63 位（留空则保持原密码）';
							return;
						}
						saveBtn.disabled = true;
						saveBtn.textContent = '保存中…';
						callWifiQuickSet(cur.section, ssid, key, !!hiddenCb.checked, !enabledCb.checked).then(function(r) {
							if (!r || !r.ok) {
								saveBtn.disabled = false;
								saveBtn.textContent = '保存并重载 Wi-Fi';
								msgEl.textContent = '保存失败：' + ((r && r.error) || '未知错误');
								return;
							}
							ui.hideModal();
							if (window.zwToast) window.zwToast('Wi-Fi 配置已保存，正在重载射频…', 'ok');
							setTimeout(function() {
								callSummary().then(function(fresh) { if (fresh && fresh.system) applyData(fresh); }).catch(function() {});
							}, 2200);
						}).catch(function() {
							saveBtn.disabled = false;
							saveBtn.textContent = '保存并重载 Wi-Fi';
							msgEl.textContent = 'RPC 调用失败';
						});
					}
				}, '保存并重载 Wi-Fi');

				ui.showModal('Wi-Fi 快捷改密与开关', [
					E('div', { 'class': 'zd-qmodal-form' }, [
						E('div', { 'class': 'zd-qmodal-row' }, [ E('label', {}, '选择射频接口'), selEl ]),
						E('div', { 'class': 'zd-qmodal-row' }, [ E('label', {}, 'Wi-Fi 名称 (SSID)'), ssidInp ]),
						E('div', { 'class': 'zd-qmodal-row' }, [ E('label', {}, '修改密码'), keyInp ]),
						E('div', { 'class': 'zd-qmodal-switches' }, [
							E('label', { 'class': 'cbi-checkbox' }, [ enabledCb, E('span', {}, '启用此无线网络') ]),
							E('label', { 'class': 'cbi-checkbox' }, [ hiddenCb, E('span', {}, '隐藏 SSID 广播') ])
						]),
						E('p', { 'class': 'zd-qmodal-hint' }, '出于安全考虑，只读接口不会回传明文密码；密码栏留空即保持现有密码不变。'),
						msgEl
					]),
					E('div', { 'class': 'right' }, [
						E('button', { 'type': 'button', 'class': 'btn', 'click': ui.hideModal }, '取消'),
						' ',
						saveBtn
					])
				]);
			}).catch(function() {
				if (window.zwToast) window.zwToast('获取无线接口配置失败，请稍后重试', 'error');
			});
		}

		function openLedModal() {
			callLedStatus().then(function(st) {
				var cur = st || { enabled: false, start_time: '23:00', end_time: '07:00', manual_override: '', is_dark: false, led_count: 0 };
				var enCb = E('input', { 'type': 'checkbox', 'checked': cur.enabled ? 'checked' : null });
				var startInp = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': cur.start_time || '23:00' });
				var endInp = E('input', { 'type': 'time', 'class': 'cbi-input-text', 'value': cur.end_time || '07:00' });
				var ovVal = cur.manual_override || '';
				var msgEl = E('div', { 'class': 'zd-qmodal-msg' }, '');

				var ovBtns = [
					{ id: '', label: '恢复定时' },
					{ id: 'on', label: '立即常亮' },
					{ id: 'off', label: '立即全灭' }
				].map(function(opt) {
					var b = E('button', {
						'type': 'button',
						'class': 'zd-qmodal-seg-btn' + (ovVal === opt.id ? ' is-active' : ''),
						'data-ov': opt.id,
						'click': function() {
							ovVal = opt.id;
							ovBtns.forEach(function(x) { x.classList.toggle('is-active', x.getAttribute('data-ov') === ovVal); });
						}
					}, opt.label);
					return b;
				});

				var saveBtn = E('button', {
					'type': 'button',
					'class': 'btn cbi-button cbi-button-apply',
					'click': function() {
						var s = (startInp.value || '23:00').slice(0, 5);
						var e = (endInp.value || '07:00').slice(0, 5);
						saveBtn.disabled = true;
						saveBtn.textContent = '应用中…';
						callLedSet(!!enCb.checked, s, e, ovVal).then(function(r) {
							if (!r || !r.ok) {
								saveBtn.disabled = false;
								saveBtn.textContent = '保存并生效';
								msgEl.textContent = '保存失败：' + ((r && r.error) || '时间格式错误');
								return;
							}
							ui.hideModal();
							if (window.zwToast) window.zwToast('LED 夜间熄灯策略已生效', 'ok');
							var ledBtn = root.querySelector('[data-act="led-sched"]');
							if (ledBtn) ledBtn.classList.toggle('is-active', ovVal === 'off' || !!enCb.checked);
						}).catch(function() {
							saveBtn.disabled = false;
							saveBtn.textContent = '保存并生效';
							msgEl.textContent = 'RPC 调用失败';
						});
					}
				}, '保存并生效');

				ui.showModal('LED 夜间定时熄灯', [
					E('div', { 'class': 'zd-qmodal-form' }, [
						E('div', { 'class': 'zd-qmodal-row' }, [
							E('label', {}, '当前状态（共 ' + (cur.led_count || 0) + ' 颗 LED）'),
							E('div', { 'class': 'zd-qmodal-seg' }, ovBtns)
						]),
						E('div', { 'class': 'zd-qmodal-switches' }, [
							E('label', { 'class': 'cbi-checkbox' }, [ enCb, E('span', {}, '启用夜间定时自动熄灯（零常驻进程）') ])
						]),
						E('div', { 'class': 'zd-qmodal-time-grid' }, [
							E('div', { 'class': 'zd-qmodal-row' }, [ E('label', {}, '熄灯时间'), startInp ]),
							E('div', { 'class': 'zd-qmodal-row' }, [ E('label', {}, '亮灯恢复时间'), endInp ])
						]),
						E('p', { 'class': 'zd-qmodal-hint' }, '支持跨午夜时段（如 23:00 – 07:00）。手动“常亮/全灭”优先于定时，点“恢复定时”即交回自动控制。'),
						msgEl
					]),
					E('div', { 'class': 'right' }, [
						E('button', { 'type': 'button', 'class': 'btn', 'click': ui.hideModal }, '取消'),
						' ',
						saveBtn
					])
				]);
			}).catch(function() {
				if (window.zwToast) window.zwToast('获取 LED 夜间熄灯状态失败，请稍后重试', 'error');
			});
		}

		function renderCharts(data, derived, force) {
			var lanesHost = root.querySelector('[data-zd="lanes-host"]');
			if (!lanesHost) return;
			if (lanesBusy && !force) {
				lanesDirty = true;
				return;
			}
			lanesDirty = false;
			var up = data.uplink || data.wan || {};
			var radios = (data.wifi && data.wifi.radios) || [];
			var lanes = [
				{
					title: (up.label || '主上行') + ' (' + (up.iface || 'wan') + ')',
					curRx: derived.uplinkRate.rx,
					curTx: derived.uplinkRate.tx,
					peakRx: derived.uplinkHist.peakRx,
					peakTx: derived.uplinkHist.peakTx,
					rx: derived.uplinkHist.rx,
					tx: derived.uplinkHist.tx
				}
			];

			if (radios.length > 0) {
				for (var i = 0; i < radios.length; i++) {
					var r = radios[i];
					var rr = derived.radioRate[r.device] || { rx: 0, tx: 0 };
					var rh = derived.radioHist[r.device] || { rx: [], tx: [], peakRx: 0, peakTx: 0 };
					lanes.push({
						title: r.band + ' 无线射频',
						curRx: rr.rx,
						curTx: rr.tx,
						peakRx: rh.peakRx,
						peakTx: rh.peakTx,
						rx: rh.rx,
						tx: rh.tx
					});
				}
			} else {
				var activeLan = (data.ports || []).filter(function(p) { return p.role !== 'wan' && p.up; }).slice(0, 2);
				for (var p = 0; p < activeLan.length; p++) {
					var pt = activeLan[p];
					var pr = derived.portRate[pt.dev] || { rx: 0, tx: 0 };
					var ph = derived.portHist[pt.dev] || { rx: [], tx: [], peakRx: 0, peakTx: 0 };
					lanes.push({
						title: pt.label + ' (' + pt.dev + ')',
						curRx: pr.rx,
						curTx: pr.tx,
						peakRx: ph.peakRx,
						peakTx: ph.peakTx,
						rx: ph.rx,
						tx: ph.tx
					});
				}
			}

			zcharts.renderThroughputLanes(lanesHost, lanes, derived.tsHist, {
				unit: prefs.unit,
				chartStyle: prefs.chart_style
			});
		}

		function renderQuality(data, derived, force) {
			var qHost = root.querySelector('[data-zd="quality-host"]');
			if (!qHost) return;
			if (qualityBusy && !force) {
				qualityDirty = true;
				return;
			}
			qualityDirty = false;
			zcharts.renderQualityHeatmap(qHost, derived.qualityHist, { unit: prefs.unit });
		}

		function renderInsights(data, derived, force) {
			var row = root.querySelector('[data-zd="insights-row"]');
			var radarPanel = root.querySelector('[data-zd="radar-panel"]');
			var radarHost = root.querySelector('[data-zd="radar-host"]');
			var ctHost = root.querySelector('[data-zd="conntrack-host"]');
			var radios = (data.wifi && data.wifi.radios) || [];
			var hasWifi = radios.length > 0;

			if (radarPanel) radarPanel.style.display = hasWifi ? '' : 'none';
			if (row) row.classList.toggle('is-single', !hasWifi);

			var openClient = function(mac) {
				if (latestData && latestDerived) {
					drawer.open('client', mac, latestData, latestDerived, { unit: prefs.unit, imgUrl: imgUrl });
				}
			};

			if (hasWifi && radarHost) {
				if (radarBusy && !force) {
					radarDirty = true;
				} else {
					radarDirty = false;
					zcharts.renderWifiRadar(radarHost, derived.clients, radios, {
						bandFilter: radarBand,
						unit: prefs.unit,
						lowPower: prefs.low_power,
						onSelectClient: openClient,
						onChangeBand: function(nextBand) {
							radarBand = nextBand || 'all';
							if (latestData && latestDerived)
								renderInsights(latestData, latestDerived, true);
						}
					});
				}
			}

			if (ctHost) {
				zcharts.renderConntrackInsights(ctHost, data.conntrack, derived.clients, {
					unit: prefs.unit,
					onSelectClient: openClient
				});
			}
		}

		var lanesHostEl = root.querySelector('[data-zd="lanes-host"]');
		if (lanesHostEl) {
			lanesHostEl.addEventListener('mouseenter', function() { lanesBusy = true; });
			lanesHostEl.addEventListener('mouseleave', function() {
				lanesBusy = false;
				if (lanesDirty && latestData && latestDerived)
					renderCharts(latestData, latestDerived, true);
			});
			lanesHostEl.addEventListener('focusin', function() { lanesBusy = true; });
			lanesHostEl.addEventListener('focusout', function(ev) {
				if (!lanesHostEl.contains(ev.relatedTarget)) {
					lanesBusy = false;
					if (lanesDirty && latestData && latestDerived)
						renderCharts(latestData, latestDerived, true);
				}
			});
		}

		var qHostEl = root.querySelector('[data-zd="quality-host"]');
		if (qHostEl) {
			qHostEl.addEventListener('mouseenter', function() { qualityBusy = true; });
			qHostEl.addEventListener('mouseleave', function() {
				qualityBusy = false;
				if (qualityDirty && latestData && latestDerived)
					renderQuality(latestData, latestDerived, true);
			});
			qHostEl.addEventListener('focusin', function() { qualityBusy = true; });
			qHostEl.addEventListener('focusout', function(ev) {
				if (!qHostEl.contains(ev.relatedTarget)) {
					qualityBusy = false;
					if (qualityDirty && latestData && latestDerived)
						renderQuality(latestData, latestDerived, true);
				}
			});
		}

		var rHostEl = root.querySelector('[data-zd="radar-host"]');
		if (rHostEl) {
			rHostEl.addEventListener('mouseenter', function() { radarBusy = true; });
			rHostEl.addEventListener('mouseleave', function() {
				radarBusy = false;
				if (radarDirty && latestData && latestDerived)
					renderInsights(latestData, latestDerived, true);
			});
			rHostEl.addEventListener('focusin', function() { radarBusy = true; });
			rHostEl.addEventListener('focusout', function(ev) {
				if (!rHostEl.contains(ev.relatedTarget)) {
					radarBusy = false;
					if (radarDirty && latestData && latestDerived)
						renderInsights(latestData, latestDerived, true);
				}
			});
		}

		function bindTopologyClicks() {
			var host = root.querySelector('[data-zd="topo-host"]');
			if (!host) return;
			var nodes = host.querySelectorAll('.zd-node');
			for (var i = 0; i < nodes.length; i++) {
				nodes[i].addEventListener('click', function() {
					var insp = this.getAttribute('data-inspect');
					var inspId = this.getAttribute('data-inspect-id') || '';
					var filterKind = this.getAttribute('data-filter');
					var filterSsid = this.getAttribute('data-filter-ssid');
					if (insp) {
						drawer.open(insp, inspId, latestData, latestDerived, { unit: prefs.unit, imgUrl: imgUrl });
					} else if (filterSsid) {
						clientTable.setFilter('wifi', filterSsid);
						var cl = root.querySelector('[data-zd="clients-host"]');
						if (cl) cl.scrollIntoView({ behavior: 'smooth', block: 'start' });
					} else if (filterKind) {
						clientTable.setFilter(filterKind, '');
						var cl2 = root.querySelector('[data-zd="clients-host"]');
						if (cl2) cl2.scrollIntoView({ behavior: 'smooth', block: 'start' });
					}
				});
			}
		}

		function renderQuickEcoStrip(data) {
			var host = root.querySelector('[data-zd="quick-eco"]');
			if (!host) return;
			var caps = data.capabilities || {};
			var sv = data.services || {};
			var fm = data.fm350 || {};
			var th = data.thermal || {};
			var pills = [];

			if (data.wizard && data.wizard.installed && !data.wizard.completed) {
				pills.push({
					label: '快速设置向导',
					val: '未完成 · 一键配置',
					tone: 'warn',
					href: L.url('admin/system/zwrt-wizard')
				});
			}
			if (caps.openbox) {
				pills.push({
					label: 'Open-Box',
					val: sv.openbox ? (sv.openbox_tun ? '运行中 · TUN' : '运行中') : '未运行',
					tone: sv.openbox ? 'ok' : 'muted',
					href: L.url('admin/services/openbox')
				});
			}
			if (fm.available || fm.active) {
				var sinrNum = (fm.sinr != null && isFinite(Number(fm.sinr))) ? Number(fm.sinr) : null;
				var lowSinr = (sinrNum != null && sinrNum < 5);
				var sigMetric = sinrNum != null ? (sinrNum + ' dB') : (fm.rsrp != null ? (fm.rsrp + ' dBm') : (fm.active ? '在线' : '离线'));
				var sig = (lowSinr ? '⚠ ' : '') + (fm.band ? (fm.band + ' · ') : '') + sigMetric;
				pills.push({
					label: 'FM350 5G',
					val: sig,
					tone: !fm.active ? 'bad' : (lowSinr ? 'bad' : 'ok'),
					href: L.url('admin/modem/fm350/overview')
				});
			}
			if (caps.turboacc) {
				var fpOn = sv.fastpath && sv.fastpath !== 'disabled';
				pills.push({
					label: 'TurboACC',
					val: zfmt.fmtFastpath(sv) + ' · ' + String(sv.tcpcca || 'cubic').toUpperCase(),
					tone: fpOn ? 'ok' : 'muted',
					href: L.url(caps.turboacc_path)
				});
			}
			if (caps.fan) {
				var fVal = !th.fan_daemon
					? '⚠ 守护未运行'
					: ((th.cpu_c != null ? (Math.round(th.cpu_c) + '°C · ') : '') +
						(th.fan_pct != null ? ('PWM ' + th.fan_pct + '%') : (th.fan_mode_cn || '智能')));
				pills.push({
					label: '温控风扇',
					val: fVal,
					tone: th.fan_daemon ? 'ok' : 'bad',
					href: L.url(caps.fan_path)
				});
			}
			if (caps.ota) {
				var ota = data.ota || {};
				var otaBadge = ota.firmware_update
					? ('固件可更新' + (ota.latest ? (' ' + ota.latest) : ''))
					: (ota.latest ? ('最新 · ' + ota.latest) : '已是最新');
				pills.push({
					label: 'ZWRT OTA',
					val: otaBadge,
					tone: ota.firmware_update ? 'warn' : 'info',
					href: L.url(caps.ota_path)
				});
			}
			if (caps.store) {
				var stObj = data.store || {};
				var hotCnt = Number(stObj.hot_updates || 0);
				pills.push({
					label: 'ZWRT 商店',
					val: hotCnt > 0 ? ('+' + hotCnt + ' 组件可更新') : '应用与热更新',
					tone: hotCnt > 0 ? 'warn' : 'info',
					href: hotCnt > 0 ? (L.url('admin/zwrt-store') + '#hot') : L.url('admin/zwrt-store')
				});
			}
			if (caps.fix) {
				var fxObj = data.fix || {};
				var critCnt = Number(fxObj.critical_count || 0);
				var pendCnt = Number(fxObj.pending_count || 0);
				if (critCnt > 0 || pendCnt > 0) {
					pills.push({
						label: '补丁与修复',
						val: critCnt > 0 ? ('⚠ ' + critCnt + ' 高危待修') : (pendCnt + ' 个待修补丁'),
						tone: critCnt > 0 ? 'bad' : 'warn',
						href: L.url('admin/system/zwrt-fix')
					});
				}
			}

			if (!pills.length) {
				host.style.display = 'none';
				return;
			}
			host.style.display = 'flex';
			host.innerHTML = pills.map(function(p) {
				return '<a class="zd-qeco-pill" href="' + p.href + '">' +
					'<i class="zd-edot is-' + p.tone + '"></i>' +
					'<span class="zd-qeco-k">' + zfmt.escHtml(p.label) + '</span>' +
					'<strong class="zd-qeco-v">' + zfmt.escHtml(p.val) + '</strong>' +
					'<span class="zd-qeco-arr">›</span>' +
					'</a>';
			}).join('');
		}

		function renderAll(data, derived) {
			if (!data || !derived) return;
			var health = derived.health;

			// Update Hero health banner + document title alert counter
			var orb = root.querySelector('[data-zd="orb"]');
			var hEl = root.querySelector('[data-zd="headline"]');
			var sEl = root.querySelector('[data-zd="subtitle"]');
			if (orb) orb.className = 'zd-orb is-' + health.tone;
			if (hEl) hEl.textContent = health.headline;
			if (sEl) sEl.textContent = health.subtitle;

			var hostName = (data.system && data.system.hostname) || 'ZWRT';
			document.title = health.attentionCount > 0
				? ('(' + health.attentionCount + ') ZWRT 仪表盘 · ' + hostName)
				: ('ZWRT 仪表盘 · ' + hostName);

			var pill = root.querySelector('[data-zd="live-pill"]');
			if (pill) {
				pill.classList.remove('is-paused', 'is-err');
				var sp = pill.querySelector('span');
				if (sp) sp.textContent = prefs.low_power ? '节能刷新' : '实时刷新';
			}

			syncControlStates();
			renderKpiStrip(data, derived);
			ztopo.renderTopology(root.querySelector('[data-zd="topo-host"]'), data, derived, {
				unit: prefs.unit,
				compact: prefs.compact_topo,
				lowPower: prefs.low_power,
				imgUrl: imgUrl
			});
			bindTopologyClicks();
			renderQuickEcoStrip(data);
			renderCharts(data, derived, false);
			renderQuality(data, derived, false);
			renderMidRight(data, derived);
			renderInsights(data, derived, false);
			clientTable.update(derived.clients, prefs.unit);
			drawer.update(data, derived, { unit: prefs.unit, imgUrl: imgUrl });
		}

		function applyData(data) {
			if (!data || !data.system) return;
			saveCachedSummary(data);
			latestData = data;
			latestDerived = store.ingest(data);
			renderAll(latestData, latestDerived);
		}

		// Wire top & section control buttons
		var unitBtns = root.querySelectorAll('[data-act="unit"]');
		for (var ub = 0; ub < unitBtns.length; ub++) {
			unitBtns[ub].addEventListener('click', function() {
				prefs.unit = this.getAttribute('data-val') === 'bytes' ? 'bytes' : 'bits';
				persistPrefs();
				renderAll(latestData, latestDerived);
			});
		}

		var csBtns = root.querySelectorAll('[data-act="chart-style"]');
		for (var cb = 0; cb < csBtns.length; cb++) {
			csBtns[cb].addEventListener('click', function() {
				prefs.chart_style = this.getAttribute('data-val') === 'bar' ? 'bar' : 'area';
				persistPrefs();
				if (latestData && latestDerived) {
					syncControlStates();
					renderCharts(latestData, latestDerived, true);
				}
			});
		}

		var lpBtn = root.querySelector('[data-act="low-power"]');
		if (lpBtn) {
			lpBtn.addEventListener('click', function() {
				prefs.low_power = !prefs.low_power;
				persistPrefs();
				renderAll(latestData, latestDerived);
			});
		}

		var probeBtn = root.querySelector('[data-act="net-probe"]');
		var probeBar = root.querySelector('[data-zd="probe-bar"]');
		var PROBE_HIST_KEY = 'zwrt_dash_probe_hist_v1';
		var probeHist = [];
		try {
			var savedHist = sessionStorage.getItem(PROBE_HIST_KEY);
			if (savedHist) probeHist = JSON.parse(savedHist) || [];
		} catch (e) {}
		if (probeBtn && probeBar) {
			probeBtn.addEventListener('click', function() {
				probeBtn.disabled = true;
				probeBtn.textContent = '测速中…';
				probeBar.style.display = 'flex';
				probeBar.innerHTML = '<span class="zd-probe-title">正在检测网络出口延迟…</span>';
				callNetProbe().then(function(res) {
					probeBtn.disabled = false;
					probeBtn.textContent = '延迟体检';
					var targets = (res && res.targets) || [];
					if (!targets.length) {
						probeBar.innerHTML = '<span class="zd-probe-title">延迟体检失败</span><button type="button" class="zd-probe-close" data-act="close-probe">✕</button>';
					} else {
						var primaryOk = null;
						for (var ti = 0; ti < targets.length; ti++) {
							if (targets[ti].ok && isFinite(Number(targets[ti].avg_ms))) {
								primaryOk = Number(targets[ti].avg_ms);
								break;
							}
						}
						if (primaryOk != null) {
							probeHist.push(Math.round(primaryOk * 10) / 10);
							if (probeHist.length > 20) probeHist = probeHist.slice(-20);
							try { sessionStorage.setItem(PROBE_HIST_KEY, JSON.stringify(probeHist)); } catch (e) {}
						}
						var sparkHtml = '';
						if (probeHist.length >= 2) {
							var pMin = Math.min.apply(null, probeHist);
							var pMax = Math.max.apply(null, probeHist);
							var jitter = Math.round((pMax - pMin) * 10) / 10;
							sparkHtml = '<span class="zd-probe-spark" title="近 ' + probeHist.length + ' 次出口延迟趋势（最小 ' + pMin + 'ms / 最大 ' + pMax + 'ms）">' +
								zcharts.renderKpiSparkline(probeHist, jitter > 50 ? 'var(--zd-warn)' : 'var(--zd-dl)') +
								'<span class="zd-probe-jitter">抖动 ' + jitter + 'ms</span></span>';
						}
						var items = targets.map(function(t) {
							var tone = !t.ok ? 'bad' : (t.avg_ms < 30 ? 'ok' : (t.avg_ms < 90 ? 'warn' : 'bad'));
							var val = t.ok ? (t.avg_ms.toFixed(1) + ' ms') : '超时';
							var loss = t.loss_pct > 0 ? (' · 丢包 ' + t.loss_pct + '%') : '';
							return '<span class="zd-probe-item is-' + tone + '">' +
								'<i class="zd-probe-dot"></i>' +
								'<span class="zd-probe-lbl">' + zfmt.escHtml(t.label) + '</span>' +
								'<span class="zd-probe-host">' + zfmt.escHtml(t.host) + '</span>' +
								'<strong class="zd-probe-val">' + zfmt.escHtml(val + loss) + '</strong>' +
								'</span>';
						}).join('');
						probeBar.innerHTML = '<span class="zd-probe-title">网络延迟体检</span><div class="zd-probe-items">' + items + sparkHtml + '</div><button type="button" class="zd-probe-close" data-act="close-probe" aria-label="关闭体检条">✕</button>';
					}
					var closeBtn = probeBar.querySelector('[data-act="close-probe"]');
					if (closeBtn) {
						closeBtn.addEventListener('click', function() {
							probeBar.style.display = 'none';
						});
					}
				}, function() {
					probeBtn.disabled = false;
					probeBtn.textContent = '延迟体检';
					probeBar.innerHTML = '<span class="zd-probe-title">无法执行延迟体检</span><button type="button" class="zd-probe-close" data-act="close-probe">✕</button>';
					var closeBtn = probeBar.querySelector('[data-act="close-probe"]');
					if (closeBtn) closeBtn.addEventListener('click', function() { probeBar.style.display = 'none'; });
				});
			});
		}

		var ipBtn = root.querySelector('[data-act="ip-check"]');
		if (ipBtn && probeBar) {
			ipBtn.addEventListener('click', function() {
				ipBtn.disabled = true;
				ipBtn.textContent = '检测中…';
				probeBar.style.display = 'flex';
				probeBar.innerHTML = '<span class="zd-probe-title">正在并行探测国内直连与国际/代理出口 IP…</span>';
				callIpCheck().then(function(res) {
					ipBtn.disabled = false;
					ipBtn.textContent = '出口分流';
					var d = (res && res.direct) || {};
					var p = (res && res.proxy) || {};
					var splitBadge = res && res.split_active
						? '<span class="zd-probe-item is-ok"><i class="zd-probe-dot"></i><strong class="zd-probe-val">✓ 国内外分流生效</strong></span>'
						: (d.ok && p.ok
							? '<span class="zd-probe-item is-warn"><i class="zd-probe-dot"></i><strong class="zd-probe-val">同出口（直连或全局）</strong></span>'
							: '<span class="zd-probe-item is-bad"><i class="zd-probe-dot"></i><strong class="zd-probe-val">部分出口不可达</strong></span>');
					var itemsHtml = '' +
						'<span class="zd-probe-item is-' + (d.ok ? 'ok' : 'bad') + '">' +
						'<i class="zd-probe-dot"></i><span class="zd-probe-lbl">国内直连 IP</span>' +
						'<strong class="zd-probe-val">' + zfmt.escHtml(d.ok ? d.ip : '超时') + '</strong></span>' +
						'<span class="zd-probe-item is-' + (p.ok ? 'ok' : 'bad') + '">' +
						'<i class="zd-probe-dot"></i><span class="zd-probe-lbl">国际 / 代理 IP</span>' +
						'<strong class="zd-probe-val">' + zfmt.escHtml(p.ok ? p.ip : '超时') + '</strong></span>' +
						splitBadge;
					probeBar.innerHTML = '<span class="zd-probe-title">出口分流检测</span><div class="zd-probe-items">' + itemsHtml + '</div><button type="button" class="zd-probe-close" data-act="close-probe" aria-label="关闭检测条">✕</button>';
					var closeBtn = probeBar.querySelector('[data-act="close-probe"]');
					if (closeBtn) closeBtn.addEventListener('click', function() { probeBar.style.display = 'none'; });
				}, function() {
					ipBtn.disabled = false;
					ipBtn.textContent = '出口分流';
					probeBar.innerHTML = '<span class="zd-probe-title">出口 IP 检测失败</span><button type="button" class="zd-probe-close" data-act="close-probe">✕</button>';
					var closeBtn = probeBar.querySelector('[data-act="close-probe"]');
					if (closeBtn) closeBtn.addEventListener('click', function() { probeBar.style.display = 'none'; });
				});
			});
		}

		var ledBtn = root.querySelector('[data-act="led-sched"]');
		if (ledBtn) {
			ledBtn.addEventListener('click', openLedModal);
			callLedStatus().then(function(st) {
				if (st && (st.is_dark || st.enabled))
					ledBtn.classList.add('is-active');
			}).catch(function() {});
		}

		var cpBtn = root.querySelector('[data-act="compact-topo"]');
		if (cpBtn) {
			cpBtn.addEventListener('click', function() {
				prefs.compact_topo = !prefs.compact_topo;
				persistPrefs();
				if (latestData && latestDerived) {
					syncControlStates();
					ztopo.renderTopology(root.querySelector('[data-zd="topo-host"]'), latestData, latestDerived, {
						unit: prefs.unit,
						compact: prefs.compact_topo,
						lowPower: prefs.low_power,
						imgUrl: imgUrl
					});
					bindTopologyClicks();
				}
			});
		}

		function runPollSummary(showErr) {
			if (pollInFlight) return Promise.resolve();
			pollInFlight = true;
			return callSummary().then(function(fresh) {
				if (fresh && fresh.system) applyData(fresh);
			}).catch(function() {
				if (showErr) {
					var pill = root.querySelector('[data-zd="live-pill"]');
					if (pill) {
						pill.classList.add('is-err');
						var sp = pill.querySelector('span');
						if (sp) sp.textContent = '重连中…';
					}
				}
			}).then(function() {
				pollInFlight = false;
			});
		}

		// Visibility-aware polling (pauses while tab is hidden, refreshes immediately on return)
		var onVisibilityChange = function() {
			if (!root.isConnected) {
				if (typeof window !== 'undefined' && typeof window._zwDashViewCleanup === 'function')
					window._zwDashViewCleanup();
				return;
			}
			var pill = root.querySelector('[data-zd="live-pill"]');
			if (document.visibilityState === 'hidden') {
				if (pill) {
					pill.classList.add('is-paused');
					var sp = pill.querySelector('span');
					if (sp) sp.textContent = '已暂停';
				}
			} else {
				runPollSummary(false);
			}
		};

		applyData(initial || {});
		if (fromCache) {
			/* SWR 缓存首帧秒出后，异步拉取实时遥测无缝更新 */
			runPollSummary(false);
		}

		function clearQuickHash() {
			try {
				if (window.location && /^#zw-/.test(window.location.hash || '') && window.history && typeof window.history.replaceState === 'function')
					window.history.replaceState(null, '', window.location.pathname + window.location.search);
			} catch (e) {}
		}

		function runQuickAction(raw) {
			if (!root.isConnected || !raw) return;
			var key = String(raw).replace(/^#?zw-/, '').toLowerCase();
			if (key === 'wifi') {
				clearQuickHash();
				openWifiQuickModal('');
			} else if (key === 'led') {
				clearQuickHash();
				openLedModal();
			} else if (key === 'redial') {
				clearQuickHash();
				trigger5gRedial(root.querySelector('[data-quick-5g="redial"]'));
			} else if (key === 'probe') {
				clearQuickHash();
				var pBtn = root.querySelector('[data-act="net-probe"]');
				if (pBtn && !pBtn.disabled) pBtn.click();
			} else if (key === 'ipcheck') {
				clearQuickHash();
				var iBtn = root.querySelector('[data-act="ip-check"]');
				if (iBtn && !iBtn.disabled) iBtn.click();
			}
		}

		if (typeof window !== 'undefined') {
			if (typeof window._zwDashViewCleanup === 'function')
				window._zwDashViewCleanup();
			else if (typeof window._zwDashQuickActionCleanup === 'function')
				window._zwDashQuickActionCleanup();
			var onCustomQuick = function(ev) {
				var act = ev && ev.detail && ev.detail.action;
				if (act) runQuickAction(act);
			};
			var onHashQuick = function() {
				if (window.location && /^#zw-/.test(window.location.hash || ''))
					runQuickAction(window.location.hash);
			};
			var cleanedUp = false;
			var cleanupView = function() {
				if (cleanedUp) return;
				cleanedUp = true;
				document.removeEventListener('visibilitychange', onVisibilityChange);
				window.removeEventListener('pagehide', cleanupView);
				window.removeEventListener('zwrt:quick-action', onCustomQuick);
				window.removeEventListener('hashchange', onHashQuick);
				if (drawer && typeof drawer.destroy === 'function')
					drawer.destroy();
			};
			document.addEventListener('visibilitychange', onVisibilityChange);
			window.addEventListener('pagehide', cleanupView);
			window.addEventListener('zwrt:quick-action', onCustomQuick);
			window.addEventListener('hashchange', onHashQuick);
			window._zwDashViewCleanup = cleanupView;
			window._zwDashQuickActionCleanup = cleanupView;
			if (window.location && /^#zw-/.test(window.location.hash || '')) {
				var pendingHash = window.location.hash;
				setTimeout(function() { runQuickAction(pendingHash); }, 120);
			}
		}

		poll.add(function() {
			if (!root.isConnected) {
				if (typeof window !== 'undefined' && typeof window._zwDashViewCleanup === 'function')
					window._zwDashViewCleanup();
				return Promise.resolve();
			}
			if (document.visibilityState === 'hidden')
				return Promise.resolve();
			pollTick++;
			if (prefs.low_power && (pollTick % 2) === 1)
				return Promise.resolve();
			return runPollSummary(true);
		}, 3);

		return root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
