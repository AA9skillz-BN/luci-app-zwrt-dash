'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';
'require zwrt_dash.motion as zmotion';

/*
 * ZWRT Dashboard v2.9 — Canvas 2D Fiber-Optic Topology x AP3000M CNC Digital Twin
 * Persistent DOM incremental patching, hover spotlight, and motion-activity pacing.
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

var PAUSE_STORAGE_KEY = 'zw-dash-topo-paused';

function readPausedPref() {
	try {
		if (typeof window !== 'undefined' && window.localStorage)
			return window.localStorage.getItem(PAUSE_STORAGE_KEY) === '1';
	} catch (e) {}
	return false;
}

function writePausedPref(paused) {
	try {
		if (typeof window !== 'undefined' && window.localStorage)
			window.localStorage.setItem(PAUSE_STORAGE_KEY, paused ? '1' : '0');
	} catch (e) {}
}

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
			'<ellipse cx="404" cy="242" rx="126" ry="54" fill="url(#zdFanMist)" class="zd-cnc-fan-glow"/>' +
			'<circle cx="294" cy="364" r="14" fill="url(#zdLedOk)" class="zd-led-pulse"/>' +
			'<circle cx="294" cy="364" r="3.4" fill="#6ee7b7"/>' +
			(linkActive ? '<circle cx="326" cy="364" r="13" fill="url(#zdLedNet)" class="zd-led-pulse"/><circle cx="326" cy="364" r="3.2" fill="#7dd3fc"/>' : '') +
			(p0.up ? '<circle cx="484" cy="364" r="11" fill="url(#zdLedOk)"/><circle cx="484" cy="364" r="2.8" fill="#34d399"/>' : '') +
			(p1.up ? '<circle cx="514" cy="364" r="11" fill="url(#zdLedNet)"/><circle cx="514" cy="364" r="2.8" fill="#38bdf8"/>' : '') +
			'</svg>' +
			'<div class="zd-cnc-badges" data-field="cnc-badges">' +
			'<span class="zd-cnc-led-chip ' + (fm.active ? 'is-ok' : 'is-dim') + '"><i></i>5G</span>' +
			'<span class="zd-cnc-led-chip ' + (p0.up ? 'is-ok' : 'is-dim') + '"><i></i>2.5G</span>' +
			'<span class="zd-cnc-led-chip ' + (p1.up ? 'is-info' : 'is-dim') + '"><i></i>WAN</span>' +
			(th.fan_pct != null ? '<span class="zd-cnc-led-chip is-cyan"><i></i>FAN ' + zfmt.escHtml(String(th.fan_pct)) + '%</span>' : '') +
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
	if (v < 4096) return 0;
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

function computeTopoSpotlight(nodeId, connections) {
	var nodes = {};
	var edges = {};
	if (!nodeId || !Array.isArray(connections) || !connections.length)
		return { nodes: nodes, edges: edges };

	var byFrom = {};
	var byTo = {};
	var uplinkEdges = [];
	for (var i = 0; i < connections.length; i++) {
		var c = connections[i];
		if (!c || !c.from || !c.to) continue;
		if (!byFrom[c.from]) byFrom[c.from] = [];
		byFrom[c.from].push(c);
		if (!byTo[c.to]) byTo[c.to] = [];
		byTo[c.to].push(c);
		if (c.to === 'center-twin')
			uplinkEdges.push(c);
	}

	function edgeKey(c) { return c.from + '->' + c.to; }

	function addOnlineUplinks() {
		var added = false;
		for (var u = 0; u < uplinkEdges.length; u++) {
			if (uplinkEdges[u].online !== false) {
				nodes[uplinkEdges[u].from] = true;
				edges[edgeKey(uplinkEdges[u])] = true;
				added = true;
			}
		}
		if (!added) {
			for (var p = 0; p < uplinkEdges.length; p++) {
				if (uplinkEdges[p].primary) {
					nodes[uplinkEdges[p].from] = true;
					edges[edgeKey(uplinkEdges[p])] = true;
					break;
				}
			}
		}
	}

	function walkDownstream(startId, onlineOnly) {
		var queue = [ startId ];
		var seen = {};
		seen[startId] = true;
		while (queue.length) {
			var cur = queue.shift();
			var outs = byFrom[cur] || [];
			for (var k = 0; k < outs.length; k++) {
				var e = outs[k];
				if (onlineOnly && e.online === false) continue;
				edges[edgeKey(e)] = true;
				nodes[e.to] = true;
				if (!seen[e.to]) {
					seen[e.to] = true;
					queue.push(e.to);
				}
			}
		}
	}

	nodes[nodeId] = true;

	if (nodeId === 'center-twin') {
		addOnlineUplinks();
		walkDownstream('center-twin', true);
		return { nodes: nodes, edges: edges };
	}

	// Check if nodeId is an uplink feeding center-twin
	var isUplink = false;
	for (var ui = 0; ui < uplinkEdges.length; ui++) {
		if (uplinkEdges[ui].from === nodeId) {
			isUplink = true;
			edges[edgeKey(uplinkEdges[ui])] = true;
			nodes['center-twin'] = true;
			break;
		}
	}
	if (isUplink) {
		walkDownstream('center-twin', true);
		return { nodes: nodes, edges: edges };
	}

	// Downstream node (radio, ssid, wired-hub, port): walk downstream online children + upstream to center-twin + active uplinks
	walkDownstream(nodeId, true);

	var upQueue = [ nodeId ];
	var upSeen = {};
	upSeen[nodeId] = true;
	var reachedCenter = false;
	while (upQueue.length) {
		var curUp = upQueue.shift();
		var ins = byTo[curUp] || [];
		for (var m = 0; m < ins.length; m++) {
			var pe = ins[m];
			// Do not blindly cross from center-twin into all uplinks here; handle online uplinks explicitly
			if (curUp === 'center-twin') continue;
			edges[edgeKey(pe)] = true;
			nodes[pe.from] = true;
			if (pe.from === 'center-twin') {
				reachedCenter = true;
			} else if (!upSeen[pe.from]) {
				upSeen[pe.from] = true;
				upQueue.push(pe.from);
			}
		}
	}
	if (reachedCenter)
		addOnlineUplinks();

	return { nodes: nodes, edges: edges };
}

function buildTopoModel(data, derived, opts) {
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
			rx: (derived.fmRate && derived.fmRate.rx) || 0,
			tx: (derived.fmRate && derived.fmRate.tx) || 0,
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
			rx: (derived.wanRate && derived.wanRate.rx) || 0,
			tx: (derived.wanRate && derived.wanRate.tx) || 0,
			linkTag: (wn.iface || 'wan') + (wanPort && wanPort.speed ? (' · ' + zfmt.fmtLinkSpeed(wanPort.speed)) : '')
		});
	}

	var connections = [];
	for (var u = 0; u < uplinks.length; u++) {
		var ul = uplinks[u];
		connections.push({
			key: ul.id + '->center-twin',
			from: ul.id,
			to: 'center-twin',
			slotIdx: u,
			slotCount: uplinks.length,
			rate: ul.rx + ul.tx,
			tone: ul.online ? (ul.primary ? 'dl' : 'info') : 'muted',
			online: ul.online,
			primary: ul.primary,
			labelTop: ul.online ? ('↓ ' + zfmt.fmtRate(ul.rx, unit)) : '未连接',
			labelMid: ul.online ? ('↑ ' + zfmt.fmtRate(ul.tx, unit)) : '',
			labelBot: ul.linkTag || ''
		});
	}

	var hasLeafCol = !compact;
	var radioNodes = [];
	var leafItems = [];
	for (var rIdx = 0; rIdx < radios.length; rIdx++) {
		var r = radios[rIdx];
		var rId = 'radio-' + r.device;
		var rRate = (derived.radioRate && derived.radioRate[r.device]) || { rx: 0, tx: 0 };
		var rClients = byRadio[r.device] || [];
		var bandTone = r.band_key === '5g' ? '5g' : (r.band_key === '6g' ? '6g' : '2g');
		radioNodes.push({
			id: rId,
			device: r.device,
			band: r.band,
			bandTone: bandTone,
			generation: r.generation || 'Wi-Fi',
			title: r.channel ? ('Ch ' + r.channel + ' · ' + r.width_mhz + ' MHz') : (r.disabled ? '已关闭' : '自动信道'),
			sub: '↓ ' + zfmt.fmtRate(rRate.rx, unit) + ' · ' + rClients.length + ' 台',
			up: !!r.up,
			clients: rClients
		});
		connections.push({
			key: 'center-twin->' + rId,
			from: 'center-twin',
			to: rId,
			rate: rRate.rx + rRate.tx,
			tone: r.up ? 'dl' : 'muted',
			online: !!r.up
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
					up: !!vif.up
				});
				connections.push({
					key: rId + '->' + sId,
					from: rId,
					to: sId,
					rate: sClients.length ? (rRate.rx + rRate.tx) : 0,
					tone: vif.up ? 'dl' : 'muted',
					online: !!vif.up
				});
			}
		}
	}

	var wiredDown = 0, wiredUp = 0;
	for (var pIdx = 0; pIdx < ports.length; pIdx++) {
		var pr = (derived.portRate && derived.portRate[ports[pIdx].dev]) || { rx: 0, tx: 0 };
		wiredDown += pr.rx;
		wiredUp += pr.tx;
	}
	var upPortsCount = ports.filter(function(p) { return p.up; }).length;
	var wiredHub = {
		upCount: upPortsCount,
		totalCount: ports.length,
		clientsCount: wiredClients.length,
		online: upPortsCount > 0,
		sub: '↓ ' + zfmt.fmtRate(wiredDown, unit) + ' · ↑ ' + zfmt.fmtRate(wiredUp, unit)
	};
	connections.push({
		key: 'center-twin->wired-hub',
		from: 'center-twin',
		to: 'wired-hub',
		rate: wiredDown + wiredUp,
		tone: upPortsCount > 0 ? 'info' : 'muted',
		online: upPortsCount > 0
	});

	var portNodes = [];
	if (hasLeafCol) {
		for (var pi = 0; pi < ports.length; pi++) {
			var pt = ports[pi];
			var ptId = 'port-' + pt.dev;
			var pRate = (derived.portRate && derived.portRate[pt.dev]) || { rx: 0, tx: 0 };
			var pErr = Number(pt.rx_errors || 0) + Number(pt.tx_errors || 0) + Number(pt.rx_dropped || 0) + Number(pt.tx_dropped || 0);
			var pHosts = byPort[pt.dev] || [];
			var hostHint = pHosts.length === 1 ? (' · ' + pHosts[0]._id.name) : (pHosts.length > 1 ? (' · ' + pHosts.length + ' 台设备') : '');
			portNodes.push({
				id: ptId,
				dev: pt.dev,
				label: pt.label,
				hostHint: hostHint,
				up: !!pt.up,
				speedTxt: pt.up ? zfmt.fmtLinkSpeed(pt.speed) : '未插入',
				rateTxt: '↓ ' + zfmt.fmtRate(pRate.rx, unit) + ' · ↑ ' + zfmt.fmtRate(pRate.tx, unit),
				err: pErr
			});
			connections.push({
				key: 'wired-hub->' + ptId,
				from: 'wired-hub',
				to: ptId,
				rate: pt.up ? (pRate.rx + pRate.tx) : 0,
				tone: pt.up ? 'info' : 'muted',
				online: !!pt.up
			});
		}
	}

	var sigParts = [
		compact ? 'C' : 'F',
		sys.board_name === 'airpi,ap3000m' ? 'AP' : 'GEN',
		uplinks.map(function(x) { return x.id; }).join(','),
		radioNodes.map(function(x) { return x.id; }).join(','),
		leafItems.map(function(x) { return x.id; }).join(','),
		portNodes.map(function(x) { return x.id; }).join(',')
	];

	return {
		sig: sigParts.join('|'),
		sys: sys,
		th: th,
		fm: fm,
		allPorts: data.ports || [],
		uplinks: uplinks,
		radioNodes: radioNodes,
		wiredHub: wiredHub,
		leafItems: leafItems,
		portNodes: portNodes,
		connections: connections,
		hasLeafCol: hasLeafCol,
		hotStr: derived.hotZone ? (derived.hotZone.c.toFixed(1) + '°C') : '--',
		fanStr: (th.has_fan && th.fan_pct != null) ? ('风扇 ' + th.fan_pct + '%') : ''
	};
}

function setFieldText(nodeEl, field, value) {
	if (!nodeEl || typeof nodeEl.querySelector !== 'function') return;
	var el = nodeEl.querySelector('[data-field="' + field + '"]');
	if (el) el.textContent = value == null ? '' : String(value);
}

function patchTopologyNodes(stage, model, compact) {
	if (!stage || typeof stage.querySelector !== 'function') return;

	for (var u = 0; u < model.uplinks.length; u++) {
		var ul = model.uplinks[u];
		var uEl = stage.querySelector('[data-node-id="' + ul.id + '"]');
		if (!uEl) continue;
		uEl.classList.toggle('is-online', !!ul.online);
		uEl.classList.toggle('is-offline', !ul.online);
		uEl.classList.toggle('is-primary', !!ul.primary);
		var ico = uEl.querySelector('[data-field="ico"]');
		if (ico) ico.classList.toggle('is-ok', !!ul.online);
		setFieldText(uEl, 'eye', ul.eyebrow);
		setFieldText(uEl, 'title', ul.title);
		setFieldText(uEl, 'sub', ul.sub);
		setFieldText(uEl, 'meta', ul.meta || '');
	}

	var cEl = stage.querySelector('[data-node-id="center-twin"]');
	if (cEl) {
		setFieldText(cEl, 'badge', model.sys.lan_ip || model.sys.hostname || 'ZWRT');
		setFieldText(cEl, 'model', model.sys.model || 'ZWRT Router');
		setFieldText(cEl, 'uptime', '运行 ' + zfmt.fmtUptime(model.sys.uptime));
		setFieldText(cEl, 'hot', '最高 ' + model.hotStr);
		setFieldText(cEl, 'fan', model.fanStr);
		var badgesEl = cEl.querySelector('[data-field="cnc-badges"]');
		if (badgesEl && model.sys.board_name === 'airpi,ap3000m') {
			var p0 = model.allPorts[0] || {};
			var p1 = model.allPorts[1] || {};
			badgesEl.innerHTML =
				'<span class="zd-cnc-led-chip ' + (model.fm.active ? 'is-ok' : 'is-dim') + '"><i></i>5G</span>' +
				'<span class="zd-cnc-led-chip ' + (p0.up ? 'is-ok' : 'is-dim') + '"><i></i>2.5G</span>' +
				'<span class="zd-cnc-led-chip ' + (p1.up ? 'is-info' : 'is-dim') + '"><i></i>WAN</span>' +
				(model.th.fan_pct != null ? '<span class="zd-cnc-led-chip is-cyan"><i></i>FAN ' + zfmt.escHtml(String(model.th.fan_pct)) + '%</span>' : '');
		}
	}

	for (var r = 0; r < model.radioNodes.length; r++) {
		var rn = model.radioNodes[r];
		var rEl = stage.querySelector('[data-node-id="' + rn.id + '"]');
		if (!rEl) continue;
		rEl.classList.toggle('is-online', !!rn.up);
		rEl.classList.toggle('is-offline', !rn.up);
		setFieldText(rEl, 'gen', rn.generation);
		setFieldText(rEl, 'title', rn.title);
		setFieldText(rEl, 'sub', rn.sub);
		if (compact) {
			var rDots = rEl.querySelector('[data-field="dots"]');
			if (rDots) rDots.innerHTML = renderSignalDots(rn.clients);
		}
	}

	var whEl = stage.querySelector('[data-node-id="wired-hub"]');
	if (whEl) {
		whEl.classList.toggle('is-online', !!model.wiredHub.online);
		whEl.classList.toggle('is-offline', !model.wiredHub.online);
		setFieldText(whEl, 'gen', model.wiredHub.upCount + '/' + model.wiredHub.totalCount + ' 口在线');
		setFieldText(whEl, 'title', model.wiredHub.clientsCount + ' 台有线设备');
		setFieldText(whEl, 'sub', model.wiredHub.sub);
	}

	if (model.hasLeafCol) {
		for (var li = 0; li < model.leafItems.length; li++) {
			var lf = model.leafItems[li];
			var lEl = stage.querySelector('[data-node-id="' + lf.id + '"]');
			if (!lEl) continue;
			lEl.setAttribute('data-filter-ssid', lf.ssid);
			setFieldText(lEl, 'title', lf.ssid);
			setFieldText(lEl, 'cnt', lf.clients.length + ' 台终端');
			var lDots = lEl.querySelector('[data-field="dots"]');
			if (lDots) lDots.innerHTML = renderSignalDots(lf.clients);
		}

		for (var pi = 0; pi < model.portNodes.length; pi++) {
			var pn = model.portNodes[pi];
			var pEl = stage.querySelector('[data-node-id="' + pn.id + '"]');
			if (!pEl) continue;
			pEl.classList.toggle('is-online', !!pn.up);
			pEl.classList.toggle('is-offline', !pn.up);
			pEl.classList.toggle('has-err', pn.err > 0);
			setFieldText(pEl, 'title', pn.label);
			setFieldText(pEl, 'host', pn.hostHint);
			var spdEl = pEl.querySelector('[data-field="speed"]');
			if (spdEl) {
				spdEl.classList.toggle('is-up', !!pn.up);
				spdEl.textContent = pn.speedTxt;
			}
			setFieldText(pEl, 'rate', pn.rateTxt);
			var errEl = pEl.querySelector('[data-field="err"]');
			if (errEl) {
				errEl.textContent = pn.err > 0 ? ('错包 ' + pn.err) : '';
				errEl.style.display = pn.err > 0 ? '' : 'none';
			}
		}
	}
}

function readThemeColors(stage) {
	var colors = { dl: '#0ea5e9', info: '#2563eb', muted: 'rgba(100,116,139,0.45)' };
	try {
		if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && stage) {
			var cs = window.getComputedStyle(stage);
			if (cs && typeof cs.getPropertyValue === 'function') {
				var dl = String(cs.getPropertyValue('--zd-dl') || '').trim();
				var info = String(cs.getPropertyValue('--zd-accent') || '').trim();
				var muted = String(cs.getPropertyValue('--zd-wire-idle') || '').trim();
				if (dl) colors.dl = dl;
				if (info) colors.info = info;
				if (muted) colors.muted = muted;
			}
		}
	} catch (e) {}
	return colors;
}

function computeEdgeGeometry(stage, connections) {
	if (!stage || typeof stage.getBoundingClientRect !== 'function')
		return { width: 0, height: 0, edges: [] };
	var sr = stage.getBoundingClientRect();
	if (!sr || sr.width < 10 || sr.height < 10)
		return { width: 0, height: 0, edges: [] };

	var edges = [];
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
		var vertical = (x2 < x1 - 12);
		var d, midX, midY, c1x, c1y, c2x, c2y;
		if (vertical) {
			x1 = (rA.left + rA.right) / 2 - sr.left;
			y1 = rA.bottom - sr.top;
			x2 = (rB.left + rB.right) / 2 - sr.left;
			y2 = rB.top - sr.top;
			var cy = (y1 + y2) / 2;
			c1x = x1; c1y = cy; c2x = x2; c2y = cy;
			d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
			midX = (x1 + x2) / 2;
			midY = cy;
		} else {
			var cx = x1 + (x2 - x1) * 0.5;
			c1x = cx; c1y = y1; c2x = cx; c2y = y2;
			d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
			midX = (x1 + x2) / 2;
			midY = (y1 + y2) / 2;
		}
		var dx = x2 - x1;
		var dy = y2 - y1;
		var approxLen = Math.max(40, Math.sqrt(dx * dx + dy * dy) * 1.08);
		edges.push({
			key: conn.key || (conn.from + '->' + conn.to),
			from: conn.from,
			to: conn.to,
			x1: x1, y1: y1, x2: x2, y2: y2,
			c1x: c1x, c1y: c1y, c2x: c2x, c2y: c2y,
			vertical: vertical,
			d: d,
			midX: midX, midY: midY,
			approxLen: approxLen,
			rate: Number(conn.rate || 0),
			tone: conn.tone,
			online: conn.online,
			primary: conn.primary,
			labelTop: conn.labelTop || '',
			labelMid: conn.labelMid || '',
			labelBot: conn.labelBot || ''
		});
	}
	return { width: sr.width, height: sr.height, edges: edges };
}

function drawSvgBaseWires(st, forceLabels) {
	if (!st || !st.svg) return;
	var now = Date.now();
	if (!forceLabels && st.lastSvgMs && (now - st.lastSvgMs) < 300)
		return;
	st.lastSvgMs = now;

	var w = st.geo.width;
	var h = st.geo.height;
	if (w < 10 || h < 10) return;

	st.svg.setAttribute('viewBox', '0 0 ' + w.toFixed(0) + ' ' + h.toFixed(0));
	st.svg.setAttribute('width', w.toFixed(0));
	st.svg.setAttribute('height', h.toFixed(0));

	var useCanvasFlow = !!(st.ctx && st.active);
	var out = '';
	for (var i = 0; i < st.geo.edges.length; i++) {
		var eg = st.geo.edges[i];
		var strokeColor = eg.tone === 'dl' ? 'var(--zd-dl)' : (eg.tone === 'info' ? 'var(--zd-accent)' : 'var(--zd-wire-idle)');
		var spotFactor = (!st.spot) ? 1 : (st.spot.edges[eg.key] ? 1 : 0.16);
		var baseOp = ((eg.tone === 'muted' ? 0.30 : 0.26) * spotFactor).toFixed(2);
		out += '<path d="' + eg.d + '" fill="none" stroke="' + strokeColor + '" stroke-width="1.5" stroke-opacity="' + baseOp + '"/>';

		// Only show static/CSS dashed fallback when Canvas 2D flow is unavailable or inactive
		if (!useCanvasFlow) {
			var dur = wireDuration(eg.rate, st.lowPower || st.manualPaused || !!(st.profile && st.profile.ambientOff));
			if (dur > 0 && !st.ctx) {
				out += '<path class="zd-wire-flow" d="' + eg.d + '" fill="none" stroke="' + strokeColor + '" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 11" stroke-opacity="' + spotFactor.toFixed(2) + '" style="animation-duration:' + dur.toFixed(2) + 's"/>';
			} else if (eg.tone !== 'muted') {
				out += '<path d="' + eg.d + '" fill="none" stroke="' + strokeColor + '" stroke-width="1.6" stroke-dasharray="3 9" stroke-opacity="' + (0.48 * spotFactor).toFixed(2) + '"/>';
			}
		}

		if ((eg.labelTop || eg.labelMid || eg.labelBot) && (eg.x2 - eg.x1) >= 82) {
			out += '<g class="zd-wire-lbl" opacity="' + spotFactor.toFixed(2) + '" transform="translate(' + eg.midX.toFixed(1) + ' ' + eg.midY.toFixed(1) + ')">';
			if (eg.labelTop)
				out += '<text y="-9" text-anchor="middle" class="zd-wire-lbl-top">' + zfmt.escHtml(eg.labelTop) + '</text>';
			if (eg.labelMid)
				out += '<text y="14" text-anchor="middle" class="zd-wire-lbl-mid">' + zfmt.escHtml(eg.labelMid) + '</text>';
			if (eg.labelBot)
				out += '<text y="' + (eg.labelMid ? '26' : '15') + '" text-anchor="middle" class="zd-wire-lbl-bot">' + zfmt.escHtml(eg.labelBot) + '</text>';
			out += '</g>';
		}
	}
	st.svg.innerHTML = out;
}

function syncCanvasBackingSize(st) {
	if (!st || !st.canvas || !st.ctx) return;
	var dpr = (st.profile && st.profile.maxDpr) ? st.profile.maxDpr : 1;
	var bw = Math.max(1, Math.round(st.geo.width * dpr));
	var bh = Math.max(1, Math.round(st.geo.height * dpr));
	if (st.canvas.width !== bw || st.canvas.height !== bh) {
		st.canvas.width = bw;
		st.canvas.height = bh;
	}
	if (typeof st.ctx.setTransform === 'function')
		st.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function clearCanvas(st) {
	if (!st || !st.ctx) return;
	if (typeof st.ctx.clearRect === 'function')
		st.ctx.clearRect(0, 0, Math.max(1, st.geo.width), Math.max(1, st.geo.height));
}

function syncMotionButton(st) {
	if (!st || !st.motionBtn) return;
	var lockedByGlobal = !!(st.lowPower || (st.profile && st.profile.ambientOff));
	var effectivelyPaused = lockedByGlobal || st.manualPaused;
	st.motionBtn.disabled = lockedByGlobal;
	st.motionBtn.setAttribute('aria-pressed', effectivelyPaused ? 'true' : 'false');
	if (lockedByGlobal) {
		st.motionBtn.textContent = st.lowPower ? '节能暂停' : '静态模式';
		st.motionBtn.title = '已由节能/静态模式暂停';
	} else {
		st.motionBtn.textContent = st.manualPaused ? '▶ 恢复光流' : '⏸ 暂停光流';
		st.motionBtn.title = st.manualPaused ? '恢复拓扑光流动画' : '暂停拓扑光流动画（不影响数据刷新）';
	}
}

function applySpotlightDom(st, nodeId) {
	if (!st || !st.stage) return;
	st.activeSpotId = nodeId || null;
	if (!nodeId) {
		st.spot = null;
		st.stage.classList.remove('has-spotlight');
		var prevSpots = st.stage.querySelectorAll('.is-spot');
		for (var p = 0; p < prevSpots.length; p++)
			prevSpots[p].classList.remove('is-spot');
		drawSvgBaseWires(st, true);
		return;
	}
	var spot = computeTopoSpotlight(nodeId, st.connections);
	st.spot = spot;
	st.stage.classList.add('has-spotlight');
	var allNodes = st.stage.querySelectorAll('[data-node-id]');
	for (var i = 0; i < allNodes.length; i++) {
		var nid = allNodes[i].getAttribute('data-node-id');
		allNodes[i].classList.toggle('is-spot', !!spot.nodes[nid]);
	}
	drawSvgBaseWires(st, true);
}

function ensureParticlePool(st, key, targetCount) {
	var pool = st.particles[key];
	if (!pool) {
		pool = [];
		st.particles[key] = pool;
	}
	while (pool.length < targetCount) {
		pool.push({
			t: Math.random(),
			lat: (Math.random() + Math.random() - 1) * 0.95,
			r: 1.05 + Math.random() * 1.15,
			spd: 0.82 + Math.random() * 0.36,
			a: 0.65 + Math.random() * 0.35
		});
	}
	if (pool.length > targetCount)
		pool.length = targetCount;
	return pool;
}

function stopLoop(st) {
	if (st && st.rafId) {
		if (typeof cancelAnimationFrame === 'function')
			cancelAnimationFrame(st.rafId);
		st.rafId = 0;
	}
}

function startLoop(st) {
	if (!st || st.destroyed || st.rafId || !st.active || !st.ctx) return;
	if (typeof requestAnimationFrame !== 'function') return;

	function tick(now) {
		st.rafId = 0;
		if (st.destroyed || !st.active || !st.ctx) return;
		var ts = Number(now || Date.now());
		var fps = (st.profile && st.profile.fps > 0) ? st.profile.fps : 60;
		var minInterval = 1000 / fps;
		if (st.lastDrawMs && (ts - st.lastDrawMs) < (minInterval - 1)) {
			st.rafId = requestAnimationFrame(tick);
			return;
		}
		var dtSec = st.lastStepMs ? Math.min(0.05, Math.max(0.001, (ts - st.lastStepMs) / 1000)) : 0.016;
		st.lastStepMs = ts;
		st.lastDrawMs = ts;

		syncCanvasBackingSize(st);
		var ctx = st.ctx;
		ctx.clearRect(0, 0, Math.max(1, st.geo.width), Math.max(1, st.geo.height));

		for (var i = 0; i < st.geo.edges.length; i++) {
			var eg = st.geo.edges[i];
			var prevSr = st.smoothRates[eg.key] != null ? st.smoothRates[eg.key] : 0;
			var sr = zmotion.stepSmoothRate(prevSr, eg.rate, dtSec);
			st.smoothRates[eg.key] = sr;

			var bm = zmotion.beamMetrics(sr, st.profile);
			if (bm.idle || bm.count <= 0) continue;

			var color = eg.tone === 'dl' ? st.colors.dl : (eg.tone === 'info' ? st.colors.info : st.colors.muted);
			var spotFactor = (!st.spot) ? 1 : (st.spot.edges[eg.key] ? 1 : 0.15);

			// Soft fiber-optic ribbon aura
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(eg.x1, eg.y1);
			ctx.bezierCurveTo(eg.c1x, eg.c1y, eg.c2x, eg.c2y, eg.x2, eg.y2);
			ctx.strokeStyle = color;
			ctx.lineWidth = bm.width;
			ctx.lineCap = 'round';
			ctx.globalAlpha = 0.11 * spotFactor;
			ctx.stroke();

			// Swarm particles concentrated along normal via triangular distribution
			var pool = ensureParticlePool(st, eg.key, bm.count);
			ctx.fillStyle = color;
			var halfSpread = bm.width * 0.44;
			var invLen = 1 / Math.max(60, eg.approxLen);
			for (var p = 0; p < pool.length; p++) {
				var pt = pool[p];
				pt.t = (pt.t + bm.speed * pt.spd * dtSec * invLen) % 1;
				var pos = zmotion.smoothCubicPoint(eg.x1, eg.y1, eg.x2, eg.y2, pt.t, eg.vertical);
				var px = pos.x + pos.nx * pt.lat * halfSpread;
				var py = pos.y + pos.ny * pt.lat * halfSpread;
				ctx.globalAlpha = Math.min(1, zmotion.sineEnvelopeAlpha(pt.t) * pt.a * spotFactor);
				ctx.beginPath();
				ctx.arc(px, py, pt.r, 0, 6.2831853);
				ctx.fill();
			}
			ctx.restore();
		}

		st.rafId = requestAnimationFrame(tick);
	}

	st.rafId = requestAnimationFrame(tick);
}

function destroyTopology(container) {
	if (!container) return;
	if (container._zdRo) {
		try { container._zdRo.disconnect(); } catch (e) {}
		container._zdRo = null;
	}
	var st = container._zdTopoState;
	if (!st) return;
	st.destroyed = true;
	stopLoop(st);
	clearCanvas(st);
	if (st.motionHandle && typeof st.motionHandle.destroy === 'function')
		st.motionHandle.destroy();
	if (st.tiltHandle && typeof st.tiltHandle.destroy === 'function')
		st.tiltHandle.destroy();
	if (st.stage && st.handlers) {
		st.stage.removeEventListener('pointerover', st.handlers.onOver);
		st.stage.removeEventListener('pointerleave', st.handlers.onLeave);
		st.stage.removeEventListener('focusin', st.handlers.onFocusIn);
		st.stage.removeEventListener('focusout', st.handlers.onFocusOut);
	}
	if (st.motionBtn && st.handlers && st.handlers.onToggleMotion)
		st.motionBtn.removeEventListener('click', st.handlers.onToggleMotion);
	container._zdTopoState = null;
}

function renderTopology(container, data, derived, opts) {
	if (!container) return;
	var unit = (opts && opts.unit) || 'bits';
	var compact = !!(opts && opts.compact);
	var lowPower = !!(opts && opts.lowPower);
	var imgUrl = (opts && opts.imgUrl) || '';

	var model = buildTopoModel(data || {}, derived || {}, { unit: unit, compact: compact });
	var existing = container._zdTopoState;

	// Fast incremental path: preserve exact DOM, Canvas particle phase, spotlight & tilt
	if (existing && !existing.destroyed && existing.sig === model.sig && existing.stage) {
		var forceSvg = (existing.unit !== unit);
		existing.connections = model.connections;
		existing.lowPower = lowPower;
		existing.unit = unit;
		existing.stage.classList.toggle('is-lowpower', lowPower);
		patchTopologyNodes(existing.stage, model, compact);
		existing.geo = computeEdgeGeometry(existing.stage, model.connections);
		existing.colors = readThemeColors(existing.stage);
		var effSpot = existing.hoverNodeId || existing.focusNodeId;
		if (effSpot)
			applySpotlightDom(existing, effSpot);
		if (existing.motionHandle)
			existing.motionHandle.setLowPower(lowPower);
		if (existing.tiltHandle)
			existing.tiltHandle.setDisabled(lowPower);
		syncMotionButton(existing);
		if (!effSpot)
			drawSvgBaseWires(existing, forceSvg);
		if (existing.active && existing.ctx)
			startLoop(existing);
		return;
	}

	// Structural change: preserve smoothRates & hoverNodeId across clean teardown + rebuild
	var migratedRates = {};
	var prevHover = null;
	if (existing) {
		var keys = Object.keys(existing.smoothRates || {});
		for (var k = 0; k < keys.length; k++)
			migratedRates[keys[k]] = existing.smoothRates[keys[k]];
		prevHover = existing.hoverNodeId || existing.focusNodeId || null;
		destroyTopology(container);
	}

	var html = '<div class="zd-topo-stage ' + (compact ? 'is-compact' : '') + (lowPower ? ' is-lowpower' : '') + '">';
	html += '<div class="zd-topo-backdrop" aria-hidden="true">' +
		'<svg class="zd-pcb-svg" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice">' +
		'<g stroke="var(--zd-pcb-trace)" stroke-width="1" fill="none" opacity="0.55">' +
		'<path d="M40 70 H190 L215 95 H310"/><circle cx="310" cy="95" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M90 340 H260 L290 310 H430"/><circle cx="430" cy="310" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M740 54 H910 L935 78 H1120"/><circle cx="740" cy="54" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'<path d="M810 365 H980 L1005 340 H1160"/><circle cx="810" cy="365" r="2.5" fill="var(--zd-pcb-node)"/>' +
		'</g></svg></div>';

	html += '<canvas class="zd-topo-canvas" aria-hidden="true"></canvas>';
	html += '<svg class="zd-topo-wires" aria-hidden="true"></svg>';
	html += '<button type="button" class="zd-topo-motion-btn" aria-pressed="false">⏸ 暂停光流</button>';
	html += '<div class="zd-topo-grid">';

	// Column 1: Uplinks
	html += '<div class="zd-topo-col zd-topo-col-up">';
	for (var u = 0; u < model.uplinks.length; u++) {
		var ul = model.uplinks[u];
		var iconSvg = ul.icon === '5g'
			? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 18h2M9 14v4M14 10v8M19 6v12"/></svg>'
			: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
		html += '' +
			'<button type="button" class="zd-node zd-node-uplink ' + (ul.online ? 'is-online' : 'is-offline') + (ul.primary ? ' is-primary' : '') + '" data-node-id="' + ul.id + '" data-inspect="' + ul.kind + '">' +
			'<div class="zd-node-ico ' + (ul.online ? 'is-ok' : '') + '" data-field="ico">' + iconSvg + '</div>' +
			'<div class="zd-node-body">' +
			'<div class="zd-node-eye" data-field="eye">' + zfmt.escHtml(ul.eyebrow) + '</div>' +
			'<div class="zd-node-title" data-field="title">' + zfmt.escHtml(ul.title) + '</div>' +
			'<div class="zd-node-sub" data-field="sub">' + zfmt.escHtml(ul.sub) + '</div>' +
			'<div class="zd-node-meta" data-field="meta">' + zfmt.escHtml(ul.meta || '') + '</div>' +
			'</div>' +
			'</button>';
	}
	html += '</div>';

	// Column 2: Centerpiece Hardware CNC Digital Twin
	html += '<div class="zd-topo-col zd-topo-col-center">';
	html += '' +
		'<button type="button" class="zd-node zd-node-twin" data-node-id="center-twin" data-inspect="device">' +
		buildHardwareTwinVisual(data || {}, imgUrl, false) +
		'<div class="zd-twin-foot">' +
		'<div class="zd-twin-head">' +
		'<span class="zd-twin-eye">本机中枢 · 点击查看硬件详情</span>' +
		'<span class="zd-twin-badge" data-field="badge">' + zfmt.escHtml(model.sys.lan_ip || model.sys.hostname || 'ZWRT') + '</span>' +
		'</div>' +
		'<div class="zd-twin-model" data-field="model">' + zfmt.escHtml(model.sys.model || 'ZWRT Router') + '</div>' +
		'<div class="zd-twin-stats">' +
		'<span data-field="uptime">运行 ' + zfmt.escHtml(zfmt.fmtUptime(model.sys.uptime)) + '</span>' +
		'<span data-field="hot">最高 ' + zfmt.escHtml(model.hotStr) + '</span>' +
		'<span data-field="fan">' + zfmt.escHtml(model.fanStr) + '</span>' +
		'</div>' +
		'</div>' +
		'</button>';
	html += '</div>';

	// Column 3: Radios + Wired Hub
	html += '<div class="zd-topo-col zd-topo-col-mid">';
	for (var rIdx = 0; rIdx < model.radioNodes.length; rIdx++) {
		var rn = model.radioNodes[rIdx];
		html += '' +
			'<button type="button" class="zd-node zd-node-radio ' + (rn.up ? 'is-online' : 'is-offline') + '" data-node-id="' + rn.id + '" data-inspect="radio" data-inspect-id="' + zfmt.escHtml(rn.device) + '">' +
			'<div class="zd-radio-top">' +
			'<span class="zd-band-pill zd-band-' + rn.bandTone + '">' + zfmt.escHtml(rn.band) + '</span>' +
			'<span class="zd-gen-txt" data-field="gen">' + zfmt.escHtml(rn.generation) + '</span>' +
			'</div>' +
			'<div class="zd-node-title" data-field="title">' + zfmt.escHtml(rn.title) + '</div>' +
			'<div class="zd-node-sub" data-field="sub">' + zfmt.escHtml(rn.sub) + '</div>' +
			(compact ? '<div data-field="dots">' + renderSignalDots(rn.clients) + '</div>' : '') +
			'</button>';
	}

	html += '' +
		'<button type="button" class="zd-node zd-node-wired-hub ' + (model.wiredHub.online ? 'is-online' : 'is-offline') + '" data-node-id="wired-hub" data-filter="wired">' +
		'<div class="zd-radio-top"><span class="zd-band-pill zd-band-wired">有线接入</span><span class="zd-gen-txt" data-field="gen">' + model.wiredHub.upCount + '/' + model.wiredHub.totalCount + ' 口在线</span></div>' +
		'<div class="zd-node-title" data-field="title">' + model.wiredHub.clientsCount + ' 台有线设备</div>' +
		'<div class="zd-node-sub" data-field="sub">' + zfmt.escHtml(model.wiredHub.sub) + '</div>' +
		'</button>';
	html += '</div>';

	// Column 4: SSIDs & Physical Ports
	if (model.hasLeafCol) {
		html += '<div class="zd-topo-col zd-topo-col-leaf">';
		for (var li = 0; li < model.leafItems.length; li++) {
			var lf = model.leafItems[li];
			html += '' +
				'<button type="button" class="zd-node zd-node-leaf zd-node-ssid" data-node-id="' + lf.id + '" data-filter-ssid="' + zfmt.escHtml(lf.ssid) + '">' +
				'<div class="zd-leaf-title" data-field="title">' + zfmt.escHtml(lf.ssid) + '</div>' +
				'<div class="zd-leaf-row"><span data-field="dots">' + renderSignalDots(lf.clients) + '</span><span class="zd-leaf-cnt" data-field="cnt">' + lf.clients.length + ' 台终端</span></div>' +
				'</button>';
		}

		for (var pi = 0; pi < model.portNodes.length; pi++) {
			var pn = model.portNodes[pi];
			html += '' +
				'<button type="button" class="zd-node zd-node-leaf zd-node-port ' + (pn.up ? 'is-online' : 'is-offline') + (pn.err > 0 ? ' has-err' : '') + '" data-node-id="' + pn.id + '" data-inspect="port" data-inspect-id="' + zfmt.escHtml(pn.dev) + '">' +
				'<div class="zd-leaf-top">' +
				'<span class="zd-leaf-title"><span data-field="title">' + zfmt.escHtml(pn.label) + '</span><em class="zd-port-host" data-field="host">' + zfmt.escHtml(pn.hostHint) + '</em></span>' +
				'<span class="zd-port-spd ' + (pn.up ? 'is-up' : '') + '" data-field="speed">' + zfmt.escHtml(pn.speedTxt) + '</span>' +
				'</div>' +
				'<div class="zd-leaf-row">' +
				'<span class="zd-leaf-rate" data-field="rate">' + zfmt.escHtml(pn.rateTxt) + '</span>' +
				'<span class="zd-err-pill" data-field="err"' + (pn.err > 0 ? '' : ' style="display:none"') + '>' + (pn.err > 0 ? ('错包 ' + pn.err) : '') + '</span>' +
				'</div>' +
				'</button>';
		}
		html += '</div>';
	}

	html += '</div></div>';
	container.innerHTML = html;

	var stage = container.querySelector('.zd-topo-stage');
	if (!stage) return;
	var canvas = stage.querySelector('.zd-topo-canvas');
	var svg = stage.querySelector('.zd-topo-wires');
	var motionBtn = stage.querySelector('.zd-topo-motion-btn');
	var cncFrame = stage.querySelector('.zd-cnc-frame');
	var ctx = null;
	if (canvas && typeof canvas.getContext === 'function') {
		try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
	}

	var manualPaused = readPausedPref();
	var st = {
		sig: model.sig,
		stage: stage,
		canvas: canvas,
		ctx: ctx,
		svg: svg,
		motionBtn: motionBtn,
		connections: model.connections,
		geo: computeEdgeGeometry(stage, model.connections),
		colors: readThemeColors(stage),
		smoothRates: migratedRates,
		particles: {},
		manualPaused: manualPaused,
		lowPower: lowPower,
		unit: unit,
		profile: zmotion.getProfile(),
		active: false,
		rafId: 0,
		lastStepMs: 0,
		lastDrawMs: 0,
		lastSvgMs: 0,
		hoverNodeId: null,
		focusNodeId: null,
		activeSpotId: null,
		spot: null,
		motionHandle: null,
		tiltHandle: null,
		handlers: null,
		destroyed: false
	};

	// Bind restrained 3D tilt strictly onto .zd-cnc-frame (keeps .zd-twin-foot text crisp)
	if (cncFrame)
		st.tiltHandle = zmotion.bindTilt(cncFrame, { maxDeg: 3, disabled: lowPower });

	// Motion activity lifecycle (IO + visibility + coarse + reduced/auroraOff + manualPaused + lowPower)
	st.motionHandle = zmotion.observe(stage, function(mState) {
		if (st.destroyed) return;
		st.profile = mState;
		st.active = !!mState.active;
		syncMotionButton(st);
		if (st.tiltHandle)
			st.tiltHandle.setDisabled(st.lowPower || !mState.allowTilt);
		if (st.active && st.ctx) {
			st.lastStepMs = 0;
			drawSvgBaseWires(st, true);
			startLoop(st);
		} else {
			stopLoop(st);
			clearCanvas(st);
			drawSvgBaseWires(st, true);
		}
	}, { paused: manualPaused, lowPower: lowPower });

	var onToggleMotion = function(ev) {
		if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
		if (st.lowPower || (st.profile && st.profile.ambientOff)) return;
		st.manualPaused = !st.manualPaused;
		writePausedPref(st.manualPaused);
		syncMotionButton(st);
		if (st.motionHandle) st.motionHandle.setPaused(st.manualPaused);
	};
	if (motionBtn) motionBtn.addEventListener('click', onToggleMotion);

	// Zero-redraw spotlight hover & focus delegation (clears cleanly over empty stage gaps)
	function syncTopoSpot() {
		var eff = st.hoverNodeId || st.focusNodeId;
		if (eff !== st.activeSpotId)
			applySpotlightDom(st, eff);
	}
	var onOver = function(ev) {
		var node = ev && ev.target && ev.target.closest && ev.target.closest('.zd-node');
		if (node && stage.contains(node)) {
			st.hoverNodeId = node.getAttribute('data-node-id') || null;
		} else {
			st.hoverNodeId = null;
		}
		syncTopoSpot();
	};
	var onLeave = function() {
		st.hoverNodeId = null;
		syncTopoSpot();
	};
	var onFocusIn = function(ev) {
		var node = ev && ev.target && ev.target.closest && ev.target.closest('.zd-node');
		if (node && stage.contains(node)) {
			st.focusNodeId = node.getAttribute('data-node-id') || null;
			syncTopoSpot();
		}
	};
	var onFocusOut = function(ev) {
		if (!ev || !ev.relatedTarget || !stage.contains(ev.relatedTarget)) {
			st.focusNodeId = null;
			syncTopoSpot();
		}
	};
	st.handlers = { onOver: onOver, onLeave: onLeave, onFocusIn: onFocusIn, onFocusOut: onFocusOut, onToggleMotion: onToggleMotion };
	stage.addEventListener('pointerover', onOver);
	stage.addEventListener('pointerleave', onLeave);
	stage.addEventListener('focusin', onFocusIn);
	stage.addEventListener('focusout', onFocusOut);

	if (prevHover && stage.querySelector('[data-node-id="' + prevHover + '"]')) {
		st.hoverNodeId = prevHover;
		applySpotlightDom(st, prevHover);
	}

	if (typeof ResizeObserver !== 'undefined') {
		container._zdRo = new ResizeObserver(function() {
			if (st.destroyed) return;
			st.geo = computeEdgeGeometry(stage, st.connections);
			syncCanvasBackingSize(st);
			drawSvgBaseWires(st, true);
		});
		container._zdRo.observe(stage);
	}

	container._zdTopoState = st;
}

return baseclass.extend({
	buildHardwareTwinVisual: buildHardwareTwinVisual,
	computeTopoSpotlight: computeTopoSpotlight,
	renderTopology: renderTopology,
	destroyTopology: destroyTopology
});
