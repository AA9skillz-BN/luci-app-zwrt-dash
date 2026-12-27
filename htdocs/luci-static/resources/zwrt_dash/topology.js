'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';

/*
 * ZWRT Dashboard v2.0 — Interactive Live Network Path x AP3000M CNC Digital Twin (Scheme A)
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

function buildHardwareTwinVisual(data, imgUrl, large) {
	var sys = data.system || {};
	var th = data.thermal || {};
	var fm = data.fm350 || {};
	var ports = data.ports || [];
	var isAp3000m = (sys.board_name === 'airpi,ap3000m');
	var fanPct = th.fan_pct != null ? Number(th.fan_pct) : 0;
	var fanGlowOpacity = fanPct > 0 ? Math.min(0.88, 0.22 + (fanPct / 100) * 0.66).toFixed(2) : '0.0';
	var linkActive = fm.active || ports.some(function(p) { return p.up; });

	if (isAp3000m) {
		var p0 = ports[0] || {};
		var p1 = ports[1] || {};
		return '' +
			'<div class="zd-cnc-frame ' + (large ? 'zd-cnc-frame-lg' : '') + '">' +
			'<img class="zd-cnc-img" src="' + zfmt.escHtml(imgUrl) + '" alt="AirPi AP3000M CNC 数字孪生" draggable="false"/>' +
			'<svg class="zd-cnc-overlay" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
			'<defs>' +
			'<radialGradient id="zdLedOk" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#34d399" stop-opacity="0.95"/><stop offset="55%" stop-color="#10b981" stop-opacity="0.35"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/></radialGradient>' +
			'<radialGradient id="zdLedNet" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.95"/><stop offset="55%" stop-color="#0ea5e9" stop-opacity="0.35"/><stop offset="100%" stop-color="#0ea5e9" stop-opacity="0"/></radialGradient>' +
			'<radialGradient id="zdFanMist" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#22d3ee" stop-opacity="' + fanGlowOpacity + '"/><stop offset="65%" stop-color="#38bdf8" stop-opacity="0.14"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>' +
			'</defs>' +
			// Subtle CNC fan airflow halo
			'<ellipse cx="404" cy="242" rx="126" ry="54" fill="url(#zdFanMist)" class="zd-cnc-fan-glow"/>' +
			// Status LED halos on front face
			'<circle cx="294" cy="364" r="14" fill="url(#zdLedOk)" class="zd-led-pulse"/>' +
			'<circle cx="294" cy="364" r="3.4" fill="#6ee7b7"/>' +
			(linkActive ? '<circle cx="326" cy="364" r="13" fill="url(#zdLedNet)" class="zd-led-pulse"/><circle cx="326" cy="364" r="3.2" fill="#7dd3fc"/>' : '') +
			(p0.up ? '<circle cx="484" cy="364" r="11" fill="url(#zdLedOk)"/><circle cx="484" cy="364" r="2.8" fill="#34d399"/>' : '') +
			(p1.up ? '<circle cx="514" cy="364" r="11" fill="url(#zdLedNet)"/><circle cx="514" cy="364" r="2.8" fill="#38bdf8"/>' : '') +
			'</svg>' +
			'<div class="zd-cnc-badges">' +
			'<span class="zd-cnc-led-chip ' + (fm.active ? 'is-ok' : 'is-dim') + '"><i></i>5G</span>' +
			'<span class="zd-cnc-led-chip ' + (p0.up ? 'is-ok' : 'is-dim') + '"><i></i>2.5G</span>' +
			'<span class="zd-cnc-led-chip ' + (p1.up ? 'is-info' : 'is-dim') + '"><i></i>WAN</span>' +
			(th.fan_pct != null ? '<span class="zd-cnc-led-chip is-cyan"><i></i>FAN ' + th.fan_pct + '%</span>' : '') +
			'</div>' +
			'</div>';
	}

	// Universal isometric ZWRT vector router twin for all non-AP3000M devices
	var pSlots = '';
	var pCount = Math.min(6, Math.max(2, ports.length));
	for (var i = 0; i < pCount; i++) {
		var pt = ports[i] || {};
		var x = 104 + i * 24;
		var col = pt.up ? '#34d399' : '#475569';
		pSlots += '<rect x="' + x + '" y="94" width="16" height="11" rx="2" fill="#0f172a" stroke="' + col + '" stroke-width="1.3"/>' +
			'<circle cx="' + (x + 8) + '" cy="90" r="2" fill="' + col + '"/>';
	}
	return '' +
		'<div class="zd-cnc-frame zd-vec-frame ' + (large ? 'zd-cnc-frame-lg' : '') + '">' +
		'<svg class="zd-vec-svg" viewBox="0 0 320 150" aria-hidden="true">' +
		'<defs>' +
		'<linearGradient id="zdBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#334155"/><stop offset="55%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>' +
		'<linearGradient id="zdTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#475569"/><stop offset="100%" stop-color="#1e293b"/></linearGradient>' +
		'</defs>' +
		'<line x1="78" y1="62" x2="64" y2="16" stroke="#64748b" stroke-width="4.5" stroke-linecap="round"/>' +
		'<line x1="242" y1="62" x2="256" y2="16" stroke="#64748b" stroke-width="4.5" stroke-linecap="round"/>' +
		'<polygon points="44,64 276,64 294,84 26,84" fill="url(#zdTop)" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>' +
		'<rect x="26" y="84" width="268" height="36" rx="7" fill="url(#zdBody)" stroke="rgba(148,163,184,0.32)" stroke-width="1.2"/>' +
		'<circle cx="52" cy="100" r="4" fill="#34d399" class="zd-led-pulse"/>' +
		'<circle cx="68" cy="100" r="3.5" fill="' + (linkActive ? '#38bdf8' : '#475569') + '"/>' +
		pSlots +
		'<text x="160" y="77" text-anchor="middle" font-size="10" font-weight="700" letter-spacing="2" fill="rgba(226,232,240,0.75)" font-family="var(--zd-mono)">ZWRT HARDWARE</text>' +
		'</svg>' +
		'</div>';
}

function wireDuration(bytesPerSec, lowPower) {
	if (lowPower) return 0;
	var v = Number(bytesPerSec || 0);
	if (v < 4096) return 0; // idle
	if (v >= 25 * 1048576) return 0.45;
	if (v >= 5 * 1048576) return 0.72;
	if (v >= 512 * 1024) return 1.15;
	return 1.85;
}

function renderSignalDots(clients) {
	if (!clients || !clients.length) return '';
	var maxDots = 10;
	var out = '<span class="zd-ssid-dots">';
	for (var i = 0; i < Math.min(maxDots, clients.length); i++) {
		var sig = zfmt.signalClass(clients[i].signal_dbm);
		out += '<i class="zd-sdot zd-sdot-' + sig.tier + '" title="' + zfmt.escHtml(clients[i]._id.name + (clients[i].signal_dbm != null ? ' (' + clients[i].signal_dbm + ' dBm)' : '')) + '"></i>';
	}
	if (clients.length > maxDots)
		out += '<span class="zd-sdot-more">+' + (clients.length - maxDots) + '</span>';
	out += '</span>';
	return out;
}

function renderTopology(container, data, derived, opts) {
	if (!container) return;
	var caps = data.capabilities || {};
	var sys = data.system || {};
	var th = data.thermal || {};
	var fm = data.fm350 || {};
	var wn = data.wan || {};
	var up = data.uplink || {};
	var radios = (data.wifi && data.wifi.radios) || [];
	var ports = (data.ports || []).filter(function(p) { return p.role !== 'wan'; });
	var clients = derived.clients || [];
	var unit = (opts && opts.unit) || 'bits';
	var compact = !!(opts && opts.compact);
	var lowPower = !!(opts && opts.lowPower);
	var imgUrl = (opts && opts.imgUrl) || '';

	// Group clients by ssid+radio and by wired port
	var byIface = {};
	var byRadio = {};
	var wiredClients = [];
	var byPort = {};
	for (var i = 0; i < clients.length; i++) {
		var c = clients[i];
		if (c.type === 'wifi') {
			var rk = c.radio || '';
			if (!byRadio[rk]) byRadio[rk] = [];
			byRadio[rk].push(c);
			var ik = (c.ifname || (rk + '::' + c.ssid));
			if (!byIface[ik]) byIface[ik] = [];
			byIface[ik].push(c);
		} else {
			wiredClients.push(c);
			if (c.port) {
				if (!byPort[c.port]) byPort[c.port] = [];
				byPort[c.port].push(c);
			}
		}
	}

	// Build uplink list
	var uplinks = [];
	if (caps.modem) {
		var is5gPrimary = (up.primary === 'fm350');
		var fmSub = fm.active
			? [ fm.operator || '5G 蜂窝', fm.rat, fm.band ].filter(Boolean).join(' · ')
			: (fm.available ? '已识别待拨号' : '待机 / 检测中');
		uplinks.push({
			id: 'up-5g',
			kind: 'uplink_5g',
			icon: '5g',
			eyebrow: is5gPrimary ? '主上行 · 5G NR' : '蜂窝上行 · 5G',
			title: fm.ipv4 || fm.operator || 'FM350-GL',
			sub: fmSub,
			meta: (fm.rsrp != null ? ('RSRP ' + fm.rsrp + ' dBm') : '') + (fm.bandwidth ? (' · ' + fm.bandwidth) : ''),
			online: !!fm.active,
			primary: is5gPrimary,
			rx: derived.fmRate.rx,
			tx: derived.fmRate.tx,
			linkTag: (fm.iface || 'eth2') + (fm.usb_speed ? (' · USB ' + (fm.usb_speed === '5000' ? '5G' : fm.usb_speed + 'M')) : '')
		});
	}
	var wn6 = data.wan6 || {};
	var showWan = !caps.modem || wn.up || !!wn.ipv4 || !!wn.gateway || !!wn6.up;
	if (showWan) {
		var isWanPrimary = (up.primary !== 'fm350');
		var wanPort = (data.ports || []).filter(function(p) { return p.dev === wn.iface || p.role === 'wan'; })[0];
		var wanMetaParts = [];
		if (wn.dns && wn.dns.length) wanMetaParts.push('DNS ' + wn.dns[0]);
		if (wn6.up && (wn6.prefix || wn6.ip6)) wanMetaParts.push('IPv6 ' + (wn6.prefix || wn6.ip6));
		uplinks.push({
			id: 'up-wan',
			kind: 'uplink_wan',
			icon: 'wan',
			eyebrow: isWanPrimary ? '主上行 · 网关' : '备用上行 · WAN',
			title: wn.gateway || wn.ipv4 || (wn.iface ? wn.iface.toUpperCase() : 'WAN'),
			sub: wn.ipv4 ? ('IP ' + wn.ipv4 + (wn.proto ? ' · ' + wn.proto.toUpperCase() : '')) : (wn.up ? '链路已连通' : '网线未接入'),
			meta: wanMetaParts.join(' · '),
			online: !!(wn.up || wn6.up),
			primary: isWanPrimary,
			rx: derived.wanRate.rx,
			tx: derived.wanRate.tx,
			linkTag: (wn.iface || 'wan') + (wanPort && wanPort.speed ? (' · ' + zfmt.fmtLinkSpeed(wanPort.speed)) : '')
		});
	}

	var connections = [];
	var html = '<div class="zd-topo-stage ' + (compact ? 'is-compact' : '') + (lowPower ? ' is-lowpower' : '') + '">';

	// Subtle ambient dot-grid + faint PCB circuit trace backdrop
	html += '<div class="zd-topo-backdrop" aria-hidden="true">' +
		'<svg class="zd-pcb-svg" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice">' +
		'<g stroke="var(--zd-pcb-trace)" stroke-width="1" fill="none" opacity="0.55">' +
		'<path d="M40 70 H190 L215 95 H310"/><circle cx="310" cy="95" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M90 340 H260 L290 310 H430"/><circle cx="430" cy="310" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M740 54 H910 L935 78 H1120"/><circle cx="740" cy="54" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M810 365 H980 L1005 340 H1160"/><circle cx="810" cy="365" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'</g></svg></div>';

	// Dynamic SVG wires layer (drawn after layout)
	html += '<svg class="zd-topo-wires" aria-hidden="true"></svg>';

	html += '<div class="zd-topo-grid">';

	// Column 1: Uplinks
	html += '<div class="zd-topo-col zd-topo-col-up">';
	for (var u = 0; u < uplinks.length; u++) {
		var ul = uplinks[u];
		var iconSvg = ul.icon === '5g'
			? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 18h2M9 14v4M14 10v8M19 6v12"/></svg>'
			: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
		html += '' +
			'<button type="button" class="zd-node zd-node-uplink ' + (ul.online ? 'is-online' : 'is-offline') + (ul.primary ? ' is-primary' : '') + '" data-node-id="' + ul.id + '" data-inspect="' + ul.kind + '">' +
			'<div class="zd-node-ico ' + (ul.online ? 'is-ok' : '') + '">' + iconSvg + '</div>' +
			'<div class="zd-node-body">' +
			'<div class="zd-node-eye">' + zfmt.escHtml(ul.eyebrow) + '</div>' +
			'<div class="zd-node-title">' + zfmt.escHtml(ul.title) + '</div>' +
			'<div class="zd-node-sub">' + zfmt.escHtml(ul.sub) + '</div>' +
			(ul.meta ? '<div class="zd-node-meta">' + zfmt.escHtml(ul.meta) + '</div>' : '') +
			'</div>' +
			'</button>';

		connections.push({
			from: ul.id,
			to: 'center-twin',
			slotIdx: u,
			slotCount: uplinks.length,
			rate: ul.rx + ul.tx,
			tone: ul.online ? (ul.primary ? 'dl' : 'info') : 'muted',
			labelTop: ul.online ? ('↓ ' + zfmt.fmtRate(ul.rx, unit)) : '未连接',
			labelMid: ul.online ? ('↑ ' + zfmt.fmtRate(ul.tx, unit)) : '',
			labelBot: ul.linkTag || ''
		});
	}
	html += '</div>';

	// Column 2: Centerpiece — Scheme A Hardware CNC Digital Twin
	var hotStr = derived.hotZone ? (derived.hotZone.c.toFixed(1) + '°C') : '--';
	var fanStr = th.has_fan && th.fan_pct != null ? ('风扇 ' + th.fan_pct + '%') : '';
	html += '<div class="zd-topo-col zd-topo-col-center">';
	html += '' +
		'<button type="button" class="zd-node zd-node-twin" data-node-id="center-twin" data-inspect="device">' +
		buildHardwareTwinVisual(data, imgUrl, false) +
		'<div class="zd-twin-foot">' +
		'<div class="zd-twin-head">' +
		'<span class="zd-twin-eye">本机中枢 · 点击查看硬件详情</span>' +
		'<span class="zd-twin-badge">' + zfmt.escHtml(sys.lan_ip || sys.hostname || 'ZWRT') + '</span>' +
		'</div>' +
		'<div class="zd-twin-model">' + zfmt.escHtml(sys.model || 'ZWRT Router') + '</div>' +
		'<div class="zd-twin-stats">' +
		'<span>运行 ' + zfmt.escHtml(zfmt.fmtUptime(sys.uptime)) + '</span>' +
		'<span>最高 ' + zfmt.escHtml(hotStr) + '</span>' +
		(fanStr ? '<span>' + zfmt.escHtml(fanStr) + '</span>' : '') +
		'</div>' +
		'</div>' +
		'</button>';
	html += '</div>';

	// Column 3: Radios + Wired Hub
	var hasLeafCol = !compact;
	html += '<div class="zd-topo-col zd-topo-col-mid">';

	var leafItems = [];
	for (var rIdx = 0; rIdx < radios.length; rIdx++) {
		var r = radios[rIdx];
		var rId = 'radio-' + r.device;
		var rRate = derived.radioRate[r.device] || { rx: 0, tx: 0 };
		var rClients = byRadio[r.device] || [];
		var bandTone = r.band_key === '5g' ? '5g' : (r.band_key === '6g' ? '6g' : '2g');
		html += '' +
			'<button type="button" class="zd-node zd-node-radio ' + (r.up ? 'is-online' : 'is-offline') + '" data-node-id="' + rId + '" data-inspect="radio" data-inspect-id="' + zfmt.escHtml(r.device) + '">' +
			'<div class="zd-radio-top">' +
			'<span class="zd-band-pill zd-band-' + bandTone + '">' + zfmt.escHtml(r.band) + '</span>' +
			'<span class="zd-gen-txt">' + zfmt.escHtml(r.generation || 'Wi-Fi') + '</span>' +
			'</div>' +
			'<div class="zd-node-title">' + (r.channel ? ('Ch ' + r.channel + ' · ' + r.width_mhz + ' MHz') : (r.disabled ? '已关闭' : '自动信道')) + '</div>' +
			'<div class="zd-node-sub">↓ ' + zfmt.escHtml(zfmt.fmtRate(rRate.rx, unit)) + ' · ' + rClients.length + ' 台</div>' +
			(compact ? renderSignalDots(rClients) : '') +
			'</button>';

		connections.push({
			from: 'center-twin',
			to: rId,
			rate: rRate.rx + rRate.tx,
			tone: r.up ? 'dl' : 'muted'
		});

		if (hasLeafCol) {
			var ifaces = r.ifaces || [];
			for (var f = 0; f < ifaces.length; f++) {
				var vif = ifaces[f];
				var sId = 'ssid-' + r.device + '-' + f;
				var sClients = byIface[vif.ifname] || byIface[r.device + '::' + vif.ssid] || [];
				leafItems.push({
					kind: 'ssid',
					id: sId,
					parentId: rId,
					ssid: vif.ssid || '(隐藏网络)',
					band: r.band,
					clients: sClients,
					rate: rRate.rx + rRate.tx,
					up: vif.up
				});
			}
		}
	}

	// Wired aggregate hub node
	var wiredDown = 0, wiredUp = 0;
	for (var pIdx = 0; pIdx < ports.length; pIdx++) {
		var pr = derived.portRate[ports[pIdx].dev] || { rx: 0, tx: 0 };
		wiredDown += pr.rx;
		wiredUp += pr.tx;
	}
	var upPortsCount = ports.filter(function(p) { return p.up; }).length;
	html += '' +
		'<button type="button" class="zd-node zd-node-wired-hub ' + (upPortsCount > 0 ? 'is-online' : 'is-offline') + '" data-node-id="wired-hub" data-filter="wired">' +
		'<div class="zd-radio-top"><span class="zd-band-pill zd-band-wired">有线接入</span><span class="zd-gen-txt">' + upPortsCount + '/' + ports.length + ' 口在线</span></div>' +
		'<div class="zd-node-title">' + wiredClients.length + ' 台有线设备</div>' +
		'<div class="zd-node-sub">↓ ' + zfmt.escHtml(zfmt.fmtRate(wiredDown, unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(wiredUp, unit)) + '</div>' +
		'</button>';

	connections.push({
		from: 'center-twin',
		to: 'wired-hub',
		rate: wiredDown + wiredUp,
		tone: upPortsCount > 0 ? 'info' : 'muted'
	});

	html += '</div>'; // end col-mid

	// Column 4: SSIDs & Physical Ports (non-compact mode)
	if (hasLeafCol) {
		html += '<div class="zd-topo-col zd-topo-col-leaf">';
		for (var li = 0; li < leafItems.length; li++) {
			var lf = leafItems[li];
			html += '' +
				'<button type="button" class="zd-node zd-node-leaf zd-node-ssid" data-node-id="' + lf.id + '" data-filter-ssid="' + zfmt.escHtml(lf.ssid) + '">' +
				'<div class="zd-leaf-title">' + zfmt.escHtml(lf.ssid) + '</div>' +
				'<div class="zd-leaf-row">' + renderSignalDots(lf.clients) + '<span class="zd-leaf-cnt">' + lf.clients.length + ' 台终端</span></div>' +
				'</button>';
			connections.push({
				from: lf.parentId,
				to: lf.id,
				rate: lf.clients.length ? lf.rate : 0,
				tone: lf.up ? 'dl' : 'muted'
			});
		}

		for (var pi = 0; pi < ports.length; pi++) {
			var pt = ports[pi];
			var ptId = 'port-' + pt.dev;
			var pRate = derived.portRate[pt.dev] || { rx: 0, tx: 0 };
			var pErr = Number(pt.rx_errors || 0) + Number(pt.tx_errors || 0) + Number(pt.rx_dropped || 0) + Number(pt.tx_dropped || 0);
			var pHosts = byPort[pt.dev] || [];
			var hostHint = pHosts.length === 1 ? (' · ' + pHosts[0]._id.name) : (pHosts.length > 1 ? (' · ' + pHosts.length + ' 台设备') : '');
			html += '' +
				'<button type="button" class="zd-node zd-node-leaf zd-node-port ' + (pt.up ? 'is-online' : 'is-offline') + (pErr > 0 ? ' has-err' : '') + '" data-node-id="' + ptId + '" data-inspect="port" data-inspect-id="' + zfmt.escHtml(pt.dev) + '">' +
				'<div class="zd-leaf-top">' +
				'<span class="zd-leaf-title">' + zfmt.escHtml(pt.label) + '<em class="zd-port-host">' + zfmt.escHtml(hostHint) + '</em></span>' +
				'<span class="zd-port-spd ' + (pt.up ? 'is-up' : '') + '">' + (pt.up ? zfmt.escHtml(zfmt.fmtLinkSpeed(pt.speed)) : '未插入') + '</span>' +
				'</div>' +
				'<div class="zd-leaf-row">' +
				'<span class="zd-leaf-rate">↓ ' + zfmt.escHtml(zfmt.fmtRate(pRate.rx, unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(pRate.tx, unit)) + '</span>' +
				(pErr > 0 ? '<span class="zd-err-pill">错包 ' + pErr + '</span>' : '') +
				'</div>' +
				'</button>';
			connections.push({
				from: 'wired-hub',
				to: ptId,
				rate: pt.up ? (pRate.rx + pRate.tx) : 0,
				tone: pt.up ? 'info' : 'muted'
			});
		}
		html += '</div>'; // end col-leaf
	}

	html += '</div>'; // end grid
	html += '</div>'; // end stage

	container.innerHTML = html;

	var stage = container.querySelector('.zd-topo-stage');
	drawWires(stage, connections, lowPower);

	// Recompute wire geometry on resize
	if (typeof ResizeObserver !== 'undefined' && stage) {
		if (container._zdRo) container._zdRo.disconnect();
		container._zdRo = new ResizeObserver(function() {
			drawWires(stage, connections, lowPower);
		});
		container._zdRo.observe(stage);
	}
}

function drawWires(stage, connections, lowPower) {
	if (!stage) return;
	var svg = stage.querySelector('.zd-topo-wires');
	if (!svg) return;
	var sr = stage.getBoundingClientRect();
	if (sr.width < 10 || sr.height < 10) return;

	svg.setAttribute('viewBox', '0 0 ' + sr.width.toFixed(0) + ' ' + sr.height.toFixed(0));
	svg.setAttribute('width', sr.width.toFixed(0));
	svg.setAttribute('height', sr.height.toFixed(0));

	var out = '';
	for (var i = 0; i < connections.length; i++) {
		var conn = connections[i];
		var elA = stage.querySelector('[data-node-id="' + conn.from + '"]');
		var elB = stage.querySelector('[data-node-id="' + conn.to + '"]');
		if (!elA || !elB) continue;

		var rA = elA.getBoundingClientRect();
		var rB = elB.getBoundingClientRect();
		var x1 = rA.right - sr.left;
		var y1 = (rA.top + rA.bottom) / 2 - sr.top;
		var x2 = rB.left - sr.left;
		var y2 = (rB.top + rB.bottom) / 2 - sr.top;
		if (conn.slotCount > 1 && conn.to === 'center-twin') {
			var spread = Math.min(48, (rB.height * 0.28));
			y2 += (conn.slotIdx - (conn.slotCount - 1) / 2) * (spread * 2);
		}

		// If responsive stacked vertically (mobile), connect bottom->top
		var d;
		var midX, midY;
		if (x2 < x1 - 12) {
			x1 = (rA.left + rA.right) / 2 - sr.left;
			y1 = rA.bottom - sr.top;
			x2 = (rB.left + rB.right) / 2 - sr.left;
			y2 = rB.top - sr.top;
			var cy = (y1 + y2) / 2;
			d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + x1.toFixed(1) + ',' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ',' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
			midX = (x1 + x2) / 2;
			midY = cy;
		} else {
			var cx = x1 + (x2 - x1) * 0.5;
			d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + cx.toFixed(1) + ',' + y1.toFixed(1) + ' ' + cx.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
			midX = (x1 + x2) / 2;
			midY = (y1 + y2) / 2;
		}

		var strokeColor = conn.tone === 'dl' ? 'var(--zd-dl)' : (conn.tone === 'info' ? 'var(--zd-accent)' : 'var(--zd-wire-idle)');
		var dur = wireDuration(conn.rate, lowPower);

		// Base subtle track
		out += '<path d="' + d + '" fill="none" stroke="' + strokeColor + '" stroke-width="1.5" stroke-opacity="' + (conn.tone === 'muted' ? '0.32' : '0.28') + '"/>';
		// Flowing packet dots
		if (dur > 0) {
			out += '<path class="zd-wire-flow" d="' + d + '" fill="none" stroke="' + strokeColor + '" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="3 11" style="animation-duration:' + dur.toFixed(2) + 's"/>';
		} else if (conn.tone !== 'muted') {
			out += '<path d="' + d + '" fill="none" stroke="' + strokeColor + '" stroke-width="1.6" stroke-dasharray="3 9" stroke-opacity="0.52"/>';
		}

		// Centered 3-line rate telemetry pill on primary uplink horizontal wires
		if ((conn.labelTop || conn.labelMid || conn.labelBot) && (x2 - x1) >= 82) {
			out += '<g class="zd-wire-lbl" transform="translate(' + midX.toFixed(1) + ' ' + midY.toFixed(1) + ')">';
			if (conn.labelTop)
				out += '<text y="-9" text-anchor="middle" class="zd-wire-lbl-top">' + zfmt.escHtml(conn.labelTop) + '</text>';
			if (conn.labelMid)
				out += '<text y="14" text-anchor="middle" class="zd-wire-lbl-mid">' + zfmt.escHtml(conn.labelMid) + '</text>';
			if (conn.labelBot)
				out += '<text y="' + (conn.labelMid ? '26' : '15') + '" text-anchor="middle" class="zd-wire-lbl-bot">' + zfmt.escHtml(conn.labelBot) + '</text>';
			out += '</g>';
		}
	}
	svg.innerHTML = out;
}

return baseclass.extend({
	buildHardwareTwinVisual: buildHardwareTwinVisual,
	renderTopology: renderTopology
});
