'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';

/*
 * ZWRT Dashboard v2.0 — Searchable, Filterable, Sortable Client Intelligence Table
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

function createClientTable(container, callbacks) {
	var state = {
		query: '',
		filter: 'all', // all | wifi | wired | weak
		ssidFilter: '',
		sortKey: 'name', // name | signal | network | rate | live | exp
		sortAsc: true,
		unit: 'bits',
		clients: [],
		selectedMac: ''
	};

	function setFilter(filterKey, ssid) {
		state.filter = filterKey || 'all';
		state.ssidFilter = ssid || '';
		render();
	}

	function setSelectedMac(mac) {
		state.selectedMac = mac || '';
		var rows = container.querySelectorAll('tr[data-client-mac]');
		for (var i = 0; i < rows.length; i++) {
			rows[i].classList.toggle('is-selected', rows[i].getAttribute('data-client-mac') === state.selectedMac);
		}
	}

	function update(clients, unit) {
		state.clients = clients || [];
		state.unit = unit || 'bits';
		render();
	}

	function filteredAndSorted() {
		var q = state.query.trim().toLowerCase();
		var list = state.clients.filter(function(c) {
			if (state.filter === 'wifi' && c.type !== 'wifi') return false;
			if (state.filter === 'wired' && c.type === 'wifi') return false;
			if (state.filter === 'weak' && !(c.type === 'wifi' && c.signal_dbm != null && c.signal_dbm < -75)) return false;
			if (state.filter === 'blocked' && !c.blocked) return false;
			if (state.ssidFilter && c.ssid !== state.ssidFilter) return false;
			if (q) {
				var hay = [
					c._id.name,
					c._id.vendor,
					c.mac,
					c.ip,
					c.ssid,
					c.band,
					c.port_label,
					c.generation
				].join(' ').toLowerCase();
				if (hay.indexOf(q) < 0) return false;
			}
			return true;
		});

		var dir = state.sortAsc ? 1 : -1;
		list.sort(function(a, b) {
			var va, vb;
			if (state.sortKey === 'name') {
				return a._id.name.localeCompare(b._id.name, 'zh-Hans-CN') * dir;
			}
			if (state.sortKey === 'signal') {
				va = a.signal_dbm != null ? a.signal_dbm : (a.type === 'wired' ? 0 : -120);
				vb = b.signal_dbm != null ? b.signal_dbm : (b.type === 'wired' ? 0 : -120);
				return (va - vb) * dir;
			}
			if (state.sortKey === 'network') {
				va = a.type === 'wifi' ? (a.ssid + ' ' + a.band) : ('~' + a.port_label);
				vb = b.type === 'wifi' ? (b.ssid + ' ' + b.band) : ('~' + b.port_label);
				return va.localeCompare(vb, 'zh-Hans-CN') * dir;
			}
			if (state.sortKey === 'rate') {
				va = Number(a.tx_rate_mbps || a.port_speed || 0);
				vb = Number(b.tx_rate_mbps || b.port_speed || 0);
				return (va - vb) * dir;
			}
			if (state.sortKey === 'live') {
				return (a._rateTotal - b._rateTotal) * dir;
			}
			if (state.sortKey === 'conns') {
				return (Number(a.conns || 0) - Number(b.conns || 0)) * dir;
			}
			if (state.sortKey === 'exp') {
				return (a._exp.score - b._exp.score) * dir;
			}
			return 0;
		});
		return list;
	}

	function ensureShell() {
		if (container._zdBuilt) return;
		container._zdBuilt = true;
		container.innerHTML = '' +
			'<div class="zd-card-head zd-cl-head">' +
			'<div class="zd-card-title-grp">' +
			'<span class="zd-card-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>' +
			'<h3>在线终端洞察</h3>' +
			'<span class="zd-count-pill" data-cl="count">0</span>' +
			'</div>' +
			'<div class="zd-cl-filters" data-cl="filters"></div>' +
			'</div>' +
			'<div class="zd-cl-toolbar">' +
			'<div class="zd-search-box">' +
			'<svg class="zd-search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
			'<input type="search" class="zd-search-input" data-cl="search" placeholder="搜索设备名、IP、MAC、SSID 或物理口… (快捷键 /)"/>' +
			'<span class="zd-ssid-chip" data-cl="ssid-chip" style="display:none"></span>' +
			'</div>' +
			'</div>' +
			'<div class="zd-cl-table-wrap">' +
			'<table class="zd-cl-table">' +
			'<thead><tr>' +
			'<th data-sort="name">设备</th>' +
			'<th data-sort="signal">信号</th>' +
			'<th data-sort="network">接入网络</th>' +
			'<th data-sort="rate">协商速率</th>' +
			'<th data-sort="live">实时吞吐</th>' +
			'<th data-sort="conns">连接数</th>' +
			'<th data-sort="exp">体验评分</th>' +
			'</tr></thead>' +
			'<tbody data-cl="tbody"></tbody>' +
			'</table>' +
			'</div>';

		var searchEl = container.querySelector('[data-cl="search"]');
		if (searchEl) {
			searchEl.addEventListener('input', function() {
				state.query = this.value || '';
				renderBody();
			});
		}

		// Hotkey '/' focuses search box cleanly when not typing in an input
		document.addEventListener('keydown', function(ev) {
			if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
				var tag = (document.activeElement && document.activeElement.tagName) || '';
				if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && searchEl) {
					ev.preventDefault();
					searchEl.focus();
				}
			}
		});

		var ths = container.querySelectorAll('th[data-sort]');
		for (var i = 0; i < ths.length; i++) {
			ths[i].addEventListener('click', function() {
				var key = this.getAttribute('data-sort');
				if (state.sortKey === key) state.sortAsc = !state.sortAsc;
				else {
					state.sortKey = key;
					state.sortAsc = (key === 'name' || key === 'network');
				}
				render();
			});
		}
	}

	function renderFilters() {
		var fHost = container.querySelector('[data-cl="filters"]');
		if (!fHost) return;
		var allCnt = state.clients.length;
		var wifiCnt = state.clients.filter(function(c) { return c.type === 'wifi'; }).length;
		var wiredCnt = allCnt - wifiCnt;
		var weakCnt = state.clients.filter(function(c) { return c.type === 'wifi' && c.signal_dbm != null && c.signal_dbm < -75; }).length;
		var blockedCnt = state.clients.filter(function(c) { return !!c.blocked; }).length;

		var tabs = [
			{ id: 'all', label: '全部', cnt: allCnt },
			{ id: 'wifi', label: '无线 Wi-Fi', cnt: wifiCnt },
			{ id: 'wired', label: '有线 LAN', cnt: wiredCnt }
		];
		if (weakCnt > 0 || state.filter === 'weak')
			tabs.push({ id: 'weak', label: '弱信号', cnt: weakCnt, warn: weakCnt > 0 });
		if (blockedCnt > 0 || state.filter === 'blocked')
			tabs.push({ id: 'blocked', label: '已暂停', cnt: blockedCnt, warn: blockedCnt > 0 });

		var html = '';
		for (var i = 0; i < tabs.length; i++) {
			var t = tabs[i];
			html += '<button type="button" class="zd-fchip ' + (state.filter === t.id ? 'is-active' : '') + (t.warn ? ' is-warn' : '') + '" data-fchip="' + t.id + '">' +
				zfmt.escHtml(t.label) + ' <span>' + t.cnt + '</span></button>';
		}
		fHost.innerHTML = html;

		var btns = fHost.querySelectorAll('[data-fchip]');
		for (var b = 0; b < btns.length; b++) {
			btns[b].addEventListener('click', function() {
				state.filter = this.getAttribute('data-fchip') || 'all';
				if (state.filter !== 'wifi') state.ssidFilter = '';
				render();
			});
		}

		var ssidChip = container.querySelector('[data-cl="ssid-chip"]');
		if (ssidChip) {
			if (state.ssidFilter) {
				ssidChip.style.display = 'inline-flex';
				ssidChip.innerHTML = 'SSID: ' + zfmt.escHtml(state.ssidFilter) + ' <button type="button" aria-label="清除 SSID 筛选">✕</button>';
				var clr = ssidChip.querySelector('button');
				if (clr) clr.addEventListener('click', function() { state.ssidFilter = ''; render(); });
			} else {
				ssidChip.style.display = 'none';
				ssidChip.innerHTML = '';
			}
		}
	}

	function renderBody() {
		var tbody = container.querySelector('[data-cl="tbody"]');
		var cntEl = container.querySelector('[data-cl="count"]');
		if (!tbody) return;

		// Update header sort arrows
		var ths = container.querySelectorAll('th[data-sort]');
		for (var h = 0; h < ths.length; h++) {
			var k = ths[h].getAttribute('data-sort');
			ths[h].classList.toggle('is-sorted', k === state.sortKey);
			ths[h].setAttribute('data-dir', k === state.sortKey ? (state.sortAsc ? 'asc' : 'desc') : '');
		}

		var rows = filteredAndSorted();
		if (cntEl) cntEl.textContent = rows.length + ' / ' + state.clients.length;

		if (!rows.length) {
			tbody.innerHTML = '<tr class="zd-cl-empty"><td colspan="7">没有符合当前筛选条件的在线终端</td></tr>';
			return;
		}

		var maxLive = 65536;
		for (var m = 0; m < rows.length; m++) {
			if (rows[m]._rateTotal > maxLive) maxLive = rows[m]._rateTotal;
		}

		var html = '';
		for (var i = 0; i < rows.length; i++) {
			var c = rows[i];
			var id = c._id;
			var exp = c._exp;
			var sg = zfmt.signalClass(c.signal_dbm);
			var genCls = c.generation === 'Wi-Fi 7' ? 'g7' : (c.generation === 'Wi-Fi 6' ? 'g6' : (c.generation === 'Wi-Fi 5' ? 'g5' : (c.generation === 'Wi-Fi 4' ? 'g4' : 'gw')));

			// Device column
			var devCell = '' +
				'<div class="zd-cl-dev">' +
				'<span class="zd-cl-avatar ' + (c.type === 'wifi' ? 'is-wifi' : 'is-wired') + '">' + zfmt.deviceIconSvg(c._icon) + '</span>' +
				'<div class="zd-cl-dev-txt">' +
				'<div class="zd-cl-name">' + zfmt.escHtml(id.name) +
				(c.blocked ? '<span class="zd-blocked-badge">已暂停</span>' : '') +
				(c.ip ? '<span class="zd-cl-ip">' + zfmt.escHtml(c.ip) + '</span>' : '') + '</div>' +
				'<div class="zd-cl-meta">' +
				(c.type === 'wifi' ? '<span class="zd-gen-badge zd-' + genCls + '">' + zfmt.escHtml(c.generation) + '</span>' : '<span class="zd-gen-badge zd-gw">有线</span>') +
				(id.source === '备注' ? '<span class="zd-src-mini">备注</span>' : '') +
				'<span class="zd-cl-mac">' + zfmt.escHtml(c.mac.toUpperCase()) + (id.vendor ? ' · ' + zfmt.escHtml(id.vendor) : '') + '</span>' +
				'</div>' +
				'</div></div>';

			// Signal column
			var sigCell = c.type === 'wifi'
				? '<div class="zd-cl-sig is-' + sg.tier + '">' + zfmt.signalBarsSvg(sg.bars, sg.tier) + '<span>' + (c.signal_dbm != null ? c.signal_dbm + ' dBm' : '--') + '</span></div>'
				: '<div class="zd-cl-sig is-wired"><span class="zd-wired-dot"></span><span>有线直连</span></div>';

			// Network column
			var bandTone = c.band_key === '5g' ? '5g' : (c.band_key === '6g' ? '6g' : (c.band_key === '2g' ? '2g' : 'wired'));
			var netCell = c.type === 'wifi'
				? '<div class="zd-cl-net"><div class="zd-cl-ssid">' + zfmt.escHtml(c.ssid || '--') + '</div><div class="zd-cl-net-sub"><span class="zd-band-mini zd-band-' + bandTone + '">' + zfmt.escHtml(c.band) + '</span></div></div>'
				: '<div class="zd-cl-net"><div class="zd-cl-ssid">' + zfmt.escHtml(c.port_label || 'LAN') + '</div><div class="zd-cl-net-sub"><span class="zd-band-mini zd-band-wired">' + (c.shared_port ? '共享口' : '独占口') + '</span></div></div>';

			// Link rate column
			var rateCell;
			if (c.type === 'wifi') {
				rateCell = '<div class="zd-cl-rate"><div>↓ ' + (c.tx_rate_mbps ? zfmt.fmtLinkSpeed(c.tx_rate_mbps) : '--') + '</div>' +
					'<div class="zd-cl-rate-sub">' + (c.tx_width_mhz ? c.tx_width_mhz + ' MHz' : '') + (c.tx_mcs ? ' · ' + zfmt.escHtml(c.tx_mcs) : '') + '</div></div>';
			} else {
				rateCell = '<div class="zd-cl-rate"><div>' + (c.port_speed ? zfmt.fmtLinkSpeed(c.port_speed) : '--') + '</div>' +
					'<div class="zd-cl-rate-sub">' + zfmt.escHtml(c.port || 'Ethernet') + '</div></div>';
			}

			// Live throughput column
			var livePct = Math.min(100, Math.round((c._rateTotal / maxLive) * 100));
			var liveCell = c._rateTotal >= 1024
				? '<div class="zd-cl-live"><div class="zd-cl-live-v">' + zfmt.escHtml(zfmt.fmtRate(c._rateTotal, state.unit)) + '</div>' +
				  '<div class="zd-cl-live-bar"><i style="width:' + Math.max(4, livePct) + '%"></i></div>' +
				  '<div class="zd-cl-live-sub">↓ ' + zfmt.escHtml(zfmt.fmtRate(c._rateDown, state.unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(c._rateUp, state.unit)) + '</div></div>'
				: '<div class="zd-cl-live is-idle"><div class="zd-cl-live-v">空闲</div><div class="zd-cl-live-bar"><i></i></div></div>';

			// Active conntrack connections column
			var connsNum = Number(c.conns || 0);
			var connTone = connsNum >= 400 ? 'bad' : (connsNum >= 150 ? 'warn' : (connsNum > 0 ? 'ok' : 'idle'));
			var connCell = '<div class="zd-cl-conns is-' + connTone + '">' + (connsNum > 0 ? (connsNum + ' <span>条</span>') : '0') + '</div>';

			// Experience score column
			var expCell = '' +
				'<div class="zd-cl-exp">' +
				'<span class="zd-exp-pill is-' + exp.tier + '">' + exp.score + '</span>' +
				'<div class="zd-cl-exp-txt"><div class="zd-cl-exp-lbl">' + zfmt.escHtml(exp.label) + '</div><div class="zd-cl-exp-sub">' + zfmt.escHtml(exp.reason) + '</div></div>' +
				'</div>';

			html += '<tr class="' + (c.mac === state.selectedMac ? 'is-selected' : '') + (c.blocked ? ' is-blocked' : '') + '" data-client-mac="' + zfmt.escHtml(c.mac) + '">' +
				'<td data-label="设备">' + devCell + '</td>' +
				'<td data-label="信号">' + sigCell + '</td>' +
				'<td data-label="接入网络">' + netCell + '</td>' +
				'<td data-label="协商速率">' + rateCell + '</td>' +
				'<td data-label="实时吞吐">' + liveCell + '</td>' +
				'<td data-label="连接数">' + connCell + '</td>' +
				'<td data-label="体验评分">' + expCell + '</td>' +
				'</tr>';
		}
		tbody.innerHTML = html;

		var trEls = tbody.querySelectorAll('tr[data-client-mac]');
		for (var r = 0; r < trEls.length; r++) {
			trEls[r].addEventListener('click', function() {
				var mac = this.getAttribute('data-client-mac');
				setSelectedMac(mac);
				if (callbacks && callbacks.onSelectClient)
					callbacks.onSelectClient(mac);
			});
		}
	}

	function render() {
		ensureShell();
		renderFilters();
		renderBody();
	}

	return {
		update: update,
		setFilter: setFilter,
		setSelectedMac: setSelectedMac
	};
}

return baseclass.extend({
	createClientTable: createClientTable
});
