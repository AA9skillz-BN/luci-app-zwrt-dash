'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';

/*
 * ZWRT Dashboard v2.0 — Stateful 5-Minute Ring Buffer, Experience Scorer & Health Engine
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

var MAX_SAMPLES = 100; // 100 samples * 3s = 5 minutes

function clamp(v, lo, hi) {
	return Math.max(lo, Math.min(hi, v));
}

function pushRing(arr, val) {
	arr.push(val);
	if (arr.length > MAX_SAMPLES)
		arr.shift();
}

function rateDelta(curBytes, prevBytes, dtSec) {
	if (prevBytes == null || dtSec <= 0.1)
		return 0;
	var cur = Number(curBytes || 0);
	var prev = Number(prevBytes || 0);
	if (cur < prev)
		return 0;
	return (cur - prev) / dtSec;
}

function scoreClient(client, radios) {
	if (!client)
		return { score: 0, tier: 'muted', label: '--', reason: '' };

	if (client.type !== 'wifi') {
		if (client.shared_port) {
			return { score: 92, tier: 'ok', label: '良好', reason: '通过共享物理口或下级交换机接入' };
		}
		if (client.port_speed && client.port_speed <= 100) {
			return { score: 78, tier: 'warn', label: '一般', reason: '物理网口协商在 100 Mbps，建议检查网线' };
		}
		var spd = client.port_speed ? zfmt.fmtLinkSpeed(client.port_speed) : '有线直连';
		return { score: 98, tier: 'ok', label: '极佳', reason: '有线物理直连 (' + spd + ')，低时延高稳定' };
	}

	var score = 100;
	var notes = [];
	var sig = client.signal_dbm;

	if (sig != null) {
		if (sig < -82) {
			score -= 55;
			notes.push('无线信号极弱 (' + sig + ' dBm)');
		} else if (sig < -75) {
			score -= 35;
			notes.push('无线信号偏弱 (' + sig + ' dBm)');
		} else if (sig < -68) {
			score -= 14;
			notes.push('信号处于中等区间 (' + sig + ' dBm)');
		}
	}

	var downRate = Number(client.tx_rate_mbps || 0);
	if (downRate > 0 && downRate < 40) {
		score -= 18;
		notes.push('下行协商速率偏低 (' + downRate.toFixed(0) + ' Mbps)');
	} else if (downRate > 0 && downRate < 100 && client.band_key === '5g') {
		score -= 8;
		notes.push('5 GHz 协商速率偏低');
	}

	var pkts = Number(client.tx_packets || 0);
	if (pkts >= 100) {
		var retryPct = (Number(client.tx_retries || 0) / pkts) * 100;
		var failPct = (Number(client.tx_failed || 0) / pkts) * 100;
		if (failPct > 3) {
			score -= 18;
			notes.push('发送丢帧偏高 (' + failPct.toFixed(1) + '%)');
		} else if (retryPct > 25) {
			score -= 12;
			notes.push('无线重传率偏高 (' + retryPct.toFixed(1) + '%)');
		}
	}

	// Check if legacy client on newer Wi-Fi 6/7 radio
	var radio = null;
	for (var i = 0; i < (radios || []).length; i++) {
		if (radios[i].device === client.radio) {
			radio = radios[i];
			break;
		}
	}
	if ((client.generation === 'Wi-Fi 4' || client.generation === 'Legacy') && radio && (radio.generation === 'Wi-Fi 6' || radio.generation === 'Wi-Fi 7')) {
		score -= 5;
		notes.push(client.generation + ' 设备接入 ' + radio.generation + ' 射频，空口耗时相对较高');
	}

	score = clamp(Math.round(score), 15, 100);
	var tier = score >= 80 ? 'ok' : (score >= 55 ? 'warn' : 'bad');
	var label = score >= 90 ? '极佳' : (score >= 78 ? '良好' : (score >= 55 ? '一般' : '较弱'));
	var reason = notes.length ? notes[0] : '信号充足，链路协商处于最佳状态';
	return { score: score, tier: tier, label: label, reason: reason, notes: notes };
}

function evaluateQualitySample(data, ctx) {
	var d = data || {};
	var c = ctx || {};
	var wn = d.wan || {};
	var up = d.uplink || wn;
	var fm = d.fm350 || {};
	var ct = d.conntrack || {};
	var primary = up.primary || 'wan';
	var upOnline = (primary === 'fm350') ? !!fm.active : !!wn.up;
	var errDelta = Math.max(0, Number(c.errDelta || 0));
	var cpuPct = clamp(Math.round(Number(c.cpuPct || 0)), 0, 100);
	var sinr = (primary === 'fm350' && fm.sinr != null && isFinite(Number(fm.sinr))) ? Number(fm.sinr) : null;
	var rsrp = (primary === 'fm350' && fm.rsrp != null && isFinite(Number(fm.rsrp))) ? Number(fm.rsrp) : null;
	var ctMax = Number(ct.max || 0);
	var conntrackPct = ctMax > 0 ? clamp(Math.round((Number(ct.count || 0) / ctMax) * 100), 0, 100) : 0;

	var level = 'ok';
	var reason = (primary === 'fm350' && sinr != null)
		? ('5G 链路稳定 · SINR ' + sinr + ' dB')
		: '主上行链路稳定';

	if (!upOnline) {
		level = 'down';
		reason = '主上行链路已断开';
	} else if (errDelta >= 5) {
		level = 'bad';
		reason = '上行错包突发 (+' + errDelta + ')';
	} else if (sinr != null && sinr < 3) {
		level = 'bad';
		reason = '5G 信噪比极低 (SINR ' + sinr + ' dB)';
	} else if (rsrp != null && rsrp < -112) {
		level = 'bad';
		reason = '5G 信号极弱 (RSRP ' + rsrp + ' dBm)';
	} else if (cpuPct >= 92) {
		level = 'bad';
		reason = '处理器满载 (' + cpuPct + '%)';
	} else if (conntrackPct >= 90) {
		level = 'bad';
		reason = '连接追踪表临近上限 (' + conntrackPct + '%)';
	} else if (errDelta > 0) {
		level = 'warn';
		reason = '上行存在少量错包 (+' + errDelta + ')';
	} else if (sinr != null && sinr < 10) {
		level = 'warn';
		reason = '5G 信噪比偏低 (SINR ' + sinr + ' dB)';
	} else if (rsrp != null && rsrp < -100) {
		level = 'warn';
		reason = '5G 信号偏弱 (RSRP ' + rsrp + ' dBm)';
	} else if (cpuPct >= 75) {
		level = 'warn';
		reason = '处理器负载偏高 (' + cpuPct + '%)';
	} else if (conntrackPct >= 75) {
		level = 'warn';
		reason = '连接数占比较高 (' + conntrackPct + '%)';
	}

	return {
		ts: Number(c.nowMs || Date.now()),
		level: level,
		reason: reason,
		primary: primary,
		rx: Number(c.upRx || 0),
		tx: Number(c.upTx || 0),
		errDelta: errDelta,
		sinr: sinr,
		rsrp: rsrp,
		cpuPct: cpuPct,
		conntrackPct: conntrackPct
	};
}

function createStore() {
	var state = {
		lastTsMs: 0,
		prevCpu: null,
		cpuPct: 0,
		cpuHist: [],
		tsHist: [],
		uplinkPrev: null,
		uplinkErrPrev: null,
		qualityHist: [],
		uplinkRate: { rx: 0, tx: 0 },
		uplinkHist: { rx: [], tx: [], peakRx: 0, peakTx: 0 },
		fmPrev: null,
		fmRate: { rx: 0, tx: 0 },
		wanPrev: null,
		wanRate: { rx: 0, tx: 0 },
		radioPrev: {},
		radioRate: {},
		radioHist: {},
		portPrev: {},
		portRate: {},
		portHist: {},
		clientPrev: {},
		clientRate: {},
		clientHist: {},
		latest: null
	};

	function ingest(data) {
		var nowMs = Date.now();
		var dt = state.lastTsMs ? Math.max(0.5, (nowMs - state.lastTsMs) / 1000) : 0;
		state.lastTsMs = nowMs;
		state.latest = data;

		// 1. CPU delta
		var cpu = (data.system && data.system.cpu) || {};
		if (state.prevCpu && cpu.total > state.prevCpu.total) {
			var dtTot = cpu.total - state.prevCpu.total;
			var dtIdle = Math.max(0, cpu.idle - state.prevCpu.idle);
			state.cpuPct = clamp(Math.round(((dtTot - dtIdle) / dtTot) * 100), 0, 100);
		}
		state.prevCpu = { total: cpu.total || 0, idle: cpu.idle || 0 };
		pushRing(state.cpuHist, state.cpuPct);
		pushRing(state.tsHist, nowMs);

		// 2. Primary Uplink + 5G + WAN rates
		var up = data.uplink || data.wan || {};
		var upRx = rateDelta(up.rx_bytes, state.uplinkPrev && state.uplinkPrev.iface === up.iface ? state.uplinkPrev.rx : null, dt);
		var upTx = rateDelta(up.tx_bytes, state.uplinkPrev && state.uplinkPrev.iface === up.iface ? state.uplinkPrev.tx : null, dt);
		state.uplinkPrev = { iface: up.iface, rx: up.rx_bytes || 0, tx: up.tx_bytes || 0 };
		state.uplinkRate = { rx: upRx, tx: upTx };
		pushRing(state.uplinkHist.rx, upRx);
		pushRing(state.uplinkHist.tx, upTx);
		state.uplinkHist.peakRx = Math.max.apply(null, state.uplinkHist.rx.length ? state.uplinkHist.rx : [ 0 ]);
		state.uplinkHist.peakTx = Math.max.apply(null, state.uplinkHist.tx.length ? state.uplinkHist.tx : [ 0 ]);

		var curErr = Number(up.rx_errors || 0) + Number(up.tx_errors || 0);
		var errDelta = (state.uplinkErrPrev && state.uplinkErrPrev.iface === up.iface && curErr >= state.uplinkErrPrev.total)
			? (curErr - state.uplinkErrPrev.total)
			: 0;
		state.uplinkErrPrev = { iface: up.iface, total: curErr };
		pushRing(state.qualityHist, evaluateQualitySample(data, {
			nowMs: nowMs,
			cpuPct: state.cpuPct,
			upRx: upRx,
			upTx: upTx,
			errDelta: errDelta
		}));

		var fm = data.fm350 || {};
		state.fmRate = {
			rx: rateDelta(fm.rx_bytes, state.fmPrev ? state.fmPrev.rx : null, dt),
			tx: rateDelta(fm.tx_bytes, state.fmPrev ? state.fmPrev.tx : null, dt)
		};
		state.fmPrev = { rx: fm.rx_bytes || 0, tx: fm.tx_bytes || 0 };

		var wn = data.wan || {};
		state.wanRate = {
			rx: rateDelta(wn.rx_bytes, state.wanPrev ? state.wanPrev.rx : null, dt),
			tx: rateDelta(wn.tx_bytes, state.wanPrev ? state.wanPrev.tx : null, dt)
		};
		state.wanPrev = { rx: wn.rx_bytes || 0, tx: wn.tx_bytes || 0 };

		// 3. Per-Radio rates (note: on AP ifaces, tx_bytes = downlink to clients, rx_bytes = uplink from clients)
		var radios = (data.wifi && data.wifi.radios) || [];
		var totalWifiDown = 0;
		for (var i = 0; i < radios.length; i++) {
			var r = radios[i];
			var prevR = state.radioPrev[r.device];
			var down = rateDelta(r.tx_bytes, prevR ? prevR.tx : null, dt);
			var upl = rateDelta(r.rx_bytes, prevR ? prevR.rx : null, dt);
			state.radioPrev[r.device] = { rx: r.rx_bytes || 0, tx: r.tx_bytes || 0 };
			state.radioRate[r.device] = { rx: down, tx: upl };
			if (!state.radioHist[r.device])
				state.radioHist[r.device] = { rx: [], tx: [], peakRx: 0, peakTx: 0 };
			var rh = state.radioHist[r.device];
			pushRing(rh.rx, down);
			pushRing(rh.tx, upl);
			rh.peakRx = Math.max.apply(null, rh.rx);
			rh.peakTx = Math.max.apply(null, rh.tx);
			totalWifiDown += down;
		}

		// 4. Per-Port rates (on LAN ports: tx_bytes = downlink to host, rx_bytes = uplink from host; on WAN: rx=down, tx=up)
		var ports = data.ports || [];
		for (var j = 0; j < ports.length; j++) {
			var p = ports[j];
			var prevP = state.portPrev[p.dev];
			var pDown = p.role === 'wan'
				? rateDelta(p.rx_bytes, prevP ? prevP.rx : null, dt)
				: rateDelta(p.tx_bytes, prevP ? prevP.tx : null, dt);
			var pUp = p.role === 'wan'
				? rateDelta(p.tx_bytes, prevP ? prevP.tx : null, dt)
				: rateDelta(p.rx_bytes, prevP ? prevP.rx : null, dt);
			state.portPrev[p.dev] = { rx: p.rx_bytes || 0, tx: p.tx_bytes || 0 };
			state.portRate[p.dev] = { rx: pDown, tx: pUp };
			if (!state.portHist[p.dev])
				state.portHist[p.dev] = { rx: [], tx: [], peakRx: 0, peakTx: 0 };
			var ph = state.portHist[p.dev];
			pushRing(ph.rx, pDown);
			pushRing(ph.tx, pUp);
			ph.peakRx = Math.max.apply(null, ph.rx);
			ph.peakTx = Math.max.apply(null, ph.tx);
		}

		// 5. Enrich clients + per-client session signal & throughput sparklines
		var rawClients = data.clients || [];
		var enrichedClients = [];
		for (var k = 0; k < rawClients.length; k++) {
			var c = rawClients[k];
			var mac = String(c.mac || '').toLowerCase();
			var prevC = state.clientPrev[mac];
			// For Wi-Fi stations & solo LAN ports: tx_bytes = router->client (Download), rx_bytes = client->router (Upload)
			var cDown = rateDelta(c.tx_bytes, prevC ? prevC.tx : null, dt);
			var cUp = rateDelta(c.rx_bytes, prevC ? prevC.rx : null, dt);
			state.clientPrev[mac] = { rx: c.rx_bytes || 0, tx: c.tx_bytes || 0 };
			state.clientRate[mac] = { rx: cDown, tx: cUp };

			if (!state.clientHist[mac])
				state.clientHist[mac] = { sig: [], rate: [] };
			var ch = state.clientHist[mac];
			if (c.signal_dbm != null)
				pushRing(ch.sig, Number(c.signal_dbm));
			pushRing(ch.rate, cDown + cUp);

			var identity = zfmt.resolveClientIdentity(c);
			var iconKind = zfmt.inferDeviceIcon(c, identity);
			var exp = scoreClient(c, radios);

			enrichedClients.push(Object.assign({}, c, {
				_id: identity,
				_icon: iconKind,
				_exp: exp,
				_rateDown: cDown,
				_rateUp: cUp,
				_rateTotal: cDown + cUp,
				_sigHist: ch.sig,
				_rateHist: ch.rate
			}));
		}

		// 6. Compute hottest thermal zone
		var caps = data.capabilities || {};
		var th = data.thermal || {};
		var zones = [];
		if (caps.modem && fm.modem_c != null) zones.push({ key: 'modem', label: '5G 模组', c: Number(fm.modem_c) });
		if (th.cpu_c != null) zones.push({ key: 'cpu', label: 'SoC 核心', c: Number(th.cpu_c) });
		if (th.wifi_c != null) zones.push({ key: 'wifi', label: 'Wi-Fi 射频', c: Number(th.wifi_c) });
		if (th.phy_c != null) zones.push({ key: 'phy', label: '网口 PHY', c: Number(th.phy_c) });
		if (th.nvme_c != null) zones.push({ key: 'nvme', label: 'NVMe 存储', c: Number(th.nvme_c) });
		var hotZone = null;
		for (var z = 0; z < zones.length; z++) {
			if (!hotZone || zones[z].c > hotZone.c)
				hotZone = zones[z];
		}

		var derived = {
			cpuPct: state.cpuPct,
			cpuHist: state.cpuHist,
			tsHist: state.tsHist,
			qualityHist: state.qualityHist,
			uplinkRate: state.uplinkRate,
			uplinkHist: state.uplinkHist,
			fmRate: state.fmRate,
			wanRate: state.wanRate,
			radioRate: state.radioRate,
			radioHist: state.radioHist,
			totalWifiDown: totalWifiDown,
			portRate: state.portRate,
			portHist: state.portHist,
			clients: enrichedClients,
			thermalZones: zones,
			hotZone: hotZone
		};
		derived.health = evaluateHealth(data, derived);
		return derived;
	}

	return {
		state: state,
		ingest: ingest
	};
}

function evaluateHealth(data, derived) {
	var caps = data.capabilities || {};
	var sys = data.system || {};
	var mem = sys.mem || {};
	var disk = sys.disk || {};
	var th = data.thermal || {};
	var fm = data.fm350 || {};
	var wn = data.wan || {};
	var up = data.uplink || wn;
	var radios = (data.wifi && data.wifi.radios) || [];
	var clients = derived.clients || [];
	var cards = [];
	var attention = [];

	// 1. Uplink card
	var upOnline = (up.primary === 'fm350') ? !!fm.active : !!wn.up;
	var upErr = Number(up.rx_errors || 0) + Number(up.tx_errors || 0);
	var upState = !upOnline ? 'bad' : (upErr > 100 ? 'warn' : 'ok');
	if (upState !== 'ok')
		attention.push({ kind: upState, text: !upOnline ? '主上行链路未连接' : '上行接口存在异常错包' });
	cards.push({
		id: 'uplink',
		title: up.primary === 'fm350' ? '5G 上行链路' : '上行链路',
		state: upState,
		action: up.primary === 'fm350' ? { type: 'drawer', kind: 'uplink_5g' } : { type: 'drawer', kind: 'uplink_wan' },
		kind: 'uplink'
	});

	// 2. CPU card
	var cores = (sys.cpu && sys.cpu.cores) || 1;
	var load1 = parseFloat((sys.load && sys.load[0]) || '0') || 0;
	var cpuState = derived.cpuPct >= 90 ? 'bad' : ((derived.cpuPct >= 75 || load1 > cores * 1.5) ? 'warn' : 'ok');
	if (cpuState !== 'ok')
		attention.push({ kind: cpuState, text: '处理器负载偏高 (' + derived.cpuPct + '%)' });
	cards.push({
		id: 'cpu',
		title: '处理器',
		state: cpuState,
		action: { type: 'drawer', kind: 'device' },
		kind: 'cpu'
	});

	// 3. Memory card
	var memAvailPct = Math.max(0, 100 - Number(mem.used_pct || 0));
	var memState = memAvailPct <= 10 ? 'bad' : (memAvailPct <= 18 ? 'warn' : 'ok');
	if (memState !== 'ok')
		attention.push({ kind: memState, text: '可用内存不足 (' + memAvailPct + '%)' });
	cards.push({
		id: 'mem',
		title: '内存',
		state: memState,
		action: { type: 'drawer', kind: 'device' },
		kind: 'mem'
	});

	// 4. Thermal & Fan (or Wi-Fi radios when no thermal/fan sensors)
	if (derived.hotZone || th.has_fan) {
		var maxC = derived.hotZone ? derived.hotZone.c : 0;
		var fanDown = caps.fan && th.has_fan && !th.fan_daemon && th.fan_pwm === 0 && maxC >= 60;
		var thState = maxC >= 82 ? 'bad' : ((maxC >= 72 || fanDown) ? 'warn' : 'ok');
		if (thState !== 'ok')
			attention.push({ kind: thState, text: fanDown ? '温控风扇守护未运行' : (derived.hotZone.label + '温度偏高 (' + maxC.toFixed(1) + '°C)') });
		cards.push({
			id: 'thermal',
			title: th.has_fan ? '温控与风扇' : '硬件温度',
			state: thState,
			action: { type: 'drawer', kind: 'device' },
			kind: 'thermal'
		});
	} else {
		var enabledRadios = radios.filter(function(r) { return !r.disabled; });
		var upRadios = enabledRadios.filter(function(r) { return r.up; });
		var wState = (enabledRadios.length > 0 && upRadios.length < enabledRadios.length) ? 'warn' : 'ok';
		if (wState !== 'ok')
			attention.push({ kind: 'warn', text: '存在已启用但未拉起的 Wi-Fi 射频' });
		cards.push({
			id: 'wifi',
			title: 'WI-FI 射频',
			state: wState,
			action: { type: 'link', path: 'admin/network/wireless' },
			kind: 'wifi'
		});
	}

	// 5. Client Signal quality card
	var wifiClients = clients.filter(function(c) { return c.type === 'wifi' && c.signal_dbm != null; });
	var weakClients = wifiClients.filter(function(c) { return c.signal_dbm < -75 && !c.ignore_signal_warn; });
	var weakest = null;
	var sigBuckets = { ok: 0, good: 0, fair: 0, weak: 0 };
	for (var i = 0; i < wifiClients.length; i++) {
		var wc = wifiClients[i];
		if (!wc.ignore_signal_warn && (!weakest || wc.signal_dbm < weakest.signal_dbm))
			weakest = wc;
		if (wc.signal_dbm >= -60) sigBuckets.ok++;
		else if (wc.signal_dbm >= -68) sigBuckets.good++;
		else if (wc.signal_dbm >= -75) sigBuckets.fair++;
		else sigBuckets.weak++;
	}
	var sigState = weakClients.length > 0 ? 'warn' : 'ok';
	if (sigState !== 'ok')
		attention.push({ kind: 'warn', text: weakClients.length + ' 台无线终端信号较弱' });
	cards.push({
		id: 'signal',
		title: '终端信号',
		state: sigState,
		weakCount: weakClients.length,
		weakest: weakest,
		wifiCount: wifiClients.length,
		buckets: sigBuckets,
		action: weakClients.length > 0 ? { type: 'filter', filter: 'weak' } : { type: 'scroll', target: 'clients' },
		kind: 'signal'
	});

	// 6. Storage & Acceleration card
	var diskPct = Number(disk.used_pct || 0);
	var diskState = diskPct >= 92 ? 'bad' : (diskPct >= 82 ? 'warn' : 'ok');
	if (diskState !== 'ok')
		attention.push({ kind: diskState, text: 'Overlay 存储空间紧张 (' + diskPct + '%)' });
	cards.push({
		id: 'storage',
		title: caps.files ? '存储与文件' : '存储与加速',
		state: diskState,
		action: caps.files
			? { type: 'link', path: 'admin/system/zwrt-files' }
			: (caps.turboacc ? { type: 'link', path: caps.turboacc_path } : { type: 'drawer', kind: 'device' }),
		kind: 'storage'
	});

	// 7. System Fix critical alerts (Wave 2 cohesion)
	var fix = data.fix || {};
	var fxCrit = Number(fix.critical_count || 0);
	if (fxCrit > 0)
		attention.push({ kind: 'bad', text: fxCrit + ' 个高危系统补丁待修复', href: 'admin/system/zwrt-fix' });

	var tone = 'ok';
	for (var a = 0; a < attention.length; a++) {
		if (attention[a].kind === 'bad') { tone = 'bad'; break; }
		if (attention[a].kind === 'warn') tone = 'warn';
	}

	var headline = attention.length === 0
		? '一切运行健康'
		: (attention.length + ' 项状态需要关注');
	var subtitle = (sys.model || 'ZWRT') + ' · ' + (sys.hostname || 'ZWRT') + ' · ' + clients.length + ' 台在线终端';

	return {
		tone: tone,
		attentionCount: attention.length,
		attention: attention,
		headline: headline,
		subtitle: subtitle,
		cards: cards
	};
}

function computeRadioInsight(radio, clients, radioDown, totalWifiDown) {
	var onRadio = (clients || []).filter(function(c) { return c.type === 'wifi' && c.radio === radio.device; });
	var legacy = onRadio.filter(function(c) { return c.generation === 'Wi-Fi 4' || c.generation === 'Legacy'; });
	var weak = onRadio.filter(function(c) { return c.signal_dbm != null && c.signal_dbm < -75 && !c.ignore_signal_warn; });

	if (radio.disabled)
		return { tone: 'muted', text: '此射频已在无线配置中手动关闭' };
	if (!radio.up)
		return { tone: 'warn', text: '射频已启用但当前未拉起，建议检查信道或国家码' };
	if (weak.length > 0)
		return { tone: 'warn', text: weak.length + ' 台终端信号低于 -75 dBm，建议检查穿墙位置或调整功率' };
	if (legacy.length > 0 && (radio.generation === 'Wi-Fi 6' || radio.generation === 'Wi-Fi 7'))
		return { tone: 'info', text: legacy.length + ' 台旧制式设备 (Wi-Fi 4 及以下) 可能会占用更多空口时间' };
	if (totalWifiDown > 64000 && radioDown > 0) {
		var pct = Math.min(100, Math.round((radioDown / totalWifiDown) * 100));
		if (pct >= 65)
			return { tone: 'info', text: '当前最繁忙射频：承载全网 ' + pct + '% 的无线流量' };
	}
	if (!onRadio.length)
		return { tone: 'muted', text: '当前暂无无线终端关联，空口处于空闲状态' };
	return { tone: 'ok', text: onRadio.length + ' 台终端运行稳定，信号与协商速率良好' };
}

return baseclass.extend({
	MAX_SAMPLES: MAX_SAMPLES,
	createStore: createStore,
	scoreClient: scoreClient,
	evaluateQualitySample: evaluateQualitySample,
	evaluateHealth: evaluateHealth,
	computeRadioInsight: computeRadioInsight
});
