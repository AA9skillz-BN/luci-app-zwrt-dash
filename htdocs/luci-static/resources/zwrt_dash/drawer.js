'use strict';
'require baseclass';
'require zwrt_dash.fmt as zfmt';
'require zwrt_dash.charts as zcharts';
'require zwrt_dash.topology as ztopo';
'require zwrt_dash.motion as zmotion';

/*
 * ZWRT Dashboard v2.0 — Slide-Over Contextual Inspector Drawer
 * Supports: client, device (CNC Digital Twin), uplink_5g, uplink_wan, radio, port
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

function specRow(label, value, tone) {
	return '<div class="zd-drow"><span class="zd-dk">' + zfmt.escHtml(label) + '</span><span class="zd-dv ' + (tone ? ('is-' + tone) : '') + '">' + zfmt.escHtml(value) + '</span></div>';
}

function scoreRingSvg(score, tier) {
	var r = 22, c = 2 * Math.PI * r;
	var pct = Math.max(0, Math.min(100, Number(score || 0)));
	var off = c * (1 - pct / 100);
	var col = tier === 'bad' ? 'var(--zd-bad)' : (tier === 'warn' ? 'var(--zd-warn)' : 'var(--zd-ok)');
	return '' +
		'<div class="zd-score-ring">' +
		'<svg viewBox="0 0 56 56" aria-hidden="true">' +
		'<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="var(--zd-track)" stroke-width="5"/>' +
		'<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 28 28)"/>' +
		'</svg>' +
		'<span>' + pct + '</span>' +
		'</div>';
}

function createDrawer(hostEl, callbacks) {
	var state = {
		open: false,
		kind: null,
		id: null,
		editingAlias: false,
		draftIcon: 'auto',
		lastData: null,
		lastDerived: null,
		opts: {}
	};

	var backdrop = document.createElement('div');
	backdrop.className = 'zd-drawer-backdrop';
	backdrop.addEventListener('click', function() { close(); });

	var panel = document.createElement('aside');
	panel.className = 'zd-drawer';
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-modal', 'true');
	panel.setAttribute('aria-label', '详细遥测检查器');

	hostEl.appendChild(backdrop);
	hostEl.appendChild(panel);

	function onKeyDown(ev) {
		if (ev.key === 'Escape' && state.open) {
			ev.preventDefault();
			close();
		}
	}
	document.addEventListener('keydown', onKeyDown);

	var twinTilt = null;

	function destroyTwinTilt() {
		if (twinTilt && typeof twinTilt.destroy === 'function')
			twinTilt.destroy();
		twinTilt = null;
	}

	function close() {
		state.open = false;
		state.editingAlias = false;
		destroyTwinTilt();
		backdrop.classList.remove('is-open');
		panel.classList.remove('is-open');
	}

	function open(kind, id, data, derived, opts) {
		state.open = true;
		state.kind = kind;
		state.id = id || '';
		state.editingAlias = false;
		state.lastData = data;
		state.lastDerived = derived;
		state.opts = opts || {};
		backdrop.classList.add('is-open');
		panel.classList.add('is-open');
		render();
	}

	function update(data, derived, opts) {
		state.lastData = data;
		state.lastDerived = derived;
		if (opts) state.opts = opts;
		if (!state.open || state.editingAlias)
			return;
		render();
	}

	function renderClient(data, derived) {
		var clients = derived.clients || [];
		var c = null;
		for (var i = 0; i < clients.length; i++) {
			if (clients[i].mac === state.id) { c = clients[i]; break; }
		}
		if (!c) {
			return headerHtml('终端已离线', state.id.toUpperCase(), 'desktop') +
				'<div class="zd-drawer-body"><div class="zd-muted-note">该终端当前不在活跃列表中。</div></div>';
		}

		var unit = state.opts.unit || 'bits';
		var id = c._id;
		var exp = c._exp;
		var sigRange = '';
		if (c._sigHist && c._sigHist.length >= 2) {
			var lo = Math.min.apply(null, c._sigHist);
			var hi = Math.max.apply(null, c._sigHist);
			sigRange = '波动区间 ' + lo + ' … ' + hi + ' dBm';
		}

		var pkts = Number(c.tx_packets || 0);
		var retryPct = pkts > 0 ? ((Number(c.tx_retries || 0) / pkts) * 100).toFixed(1) + '%' : '0%';
		var failPct = pkts > 0 ? ((Number(c.tx_failed || 0) / pkts) * 100).toFixed(1) + '%' : '0%';
		var snr = (c.signal_dbm != null && c.noise_dbm != null) ? (c.signal_dbm - c.noise_dbm) + ' dB' : '--';

		var html = headerHtml(
			id.name,
			'<span class="zd-src-tag">' + zfmt.escHtml(id.source) + '</span> ' + zfmt.escHtml(c.mac.toUpperCase()) + (id.vendor ? (' · ' + zfmt.escHtml(id.vendor)) : ''),
			c._icon,
			true
		);

		html += '<div class="zd-drawer-body">';

		// Action row: Rename + WoL + Pause/Resume Internet + Wi-Fi Kick + Settings link
		html += '<div class="zd-dact-bar">' +
			'<button type="button" class="zd-dact-btn" data-dact="toggle-rename">✎ 备注与图标</button>' +
			'<button type="button" class="zd-dact-btn" data-dact="wol" title="向该设备发送 Wake-on-LAN 唤醒魔术包">⚡ 唤醒 (WoL)</button>' +
			'<button type="button" class="zd-dact-btn ' + (c.blocked ? 'is-ok' : 'is-danger') + '" data-dact="block-toggle" data-blocked="' + (c.blocked ? '1' : '0') + '" title="' + (c.blocked ? '解除该设备的 MAC 联网拦截规则' : '通过防火墙规则暂停该设备访问公网（有线与无线均生效）') + '">' + (c.blocked ? '▶ 恢复上网' : '⏸ 暂停上网') + '</button>' +
			((c.type === 'wifi' && c.ifname)
				? '<button type="button" class="zd-dact-btn is-danger" data-dact="kick" data-kick-iface="' + zfmt.escHtml(c.ifname) + '" title="强制断开该无线终端 30 秒（hostapd deauth）">✕ 踢下线</button>'
				: '') +
			((data.capabilities && data.capabilities.behav)
				? '<a class="zd-dact-link" href="' + L.url('admin/network/zwrt-behav') + '">终端管控限速 ›</a>'
				: '') +
			(c.type === 'wifi'
				? '<a class="zd-dact-link" href="' + L.url('admin/network/wireless') + '">无线设置 ›</a>'
				: '<a class="zd-dact-link" href="' + L.url('admin/network/network') + '">接口设置 ›</a>') +
			'</div>' +
			'<div class="zd-wol-msg" data-zd-wol-msg style="display:none"></div>';

		// Inline alias editor form
		if (state.editingAlias) {
			var chosenIcon = state.draftIcon || c.icon || 'auto';
			var iconGrid = '';
			for (var ic = 0; ic < zfmt.ICON_CHOICES.length; ic++) {
				var ch = zfmt.ICON_CHOICES[ic];
				iconGrid += '<button type="button" class="zd-icon-opt ' + (chosenIcon === ch.id ? 'is-active' : '') + '" data-pick-icon="' + ch.id + '" title="' + zfmt.escHtml(ch.label) + '">' +
					(ch.id === 'auto' ? '<span class="zd-auto-lbl">自动</span>' : zfmt.deviceIconSvg(ch.id)) +
					'</button>';
			}
			html += '' +
				'<form class="zd-alias-form" data-alias-mac="' + zfmt.escHtml(c.mac) + '">' +
				'<label class="zd-af-lbl">自定义设备名称</label>' +
				'<input type="text" class="zd-af-input" name="alias_name" maxlength="48" placeholder="例如：客厅 Apple TV / 我的 MacBook" value="' + zfmt.escHtml(c.alias || '') + '"/>' +
				'<label class="zd-af-lbl">设备图标</label>' +
				'<div class="zd-icon-grid">' + iconGrid + '</div>' +
				(c.type === 'wifi'
					? '<label class="zd-af-check"><input type="checkbox" name="ignore_warn"' + (c.ignore_signal_warn ? ' checked' : '') + '/> 忽略该设备的弱信号健康告警（远距离 IoT 适用）</label>'
					: '') +
				'<div class="zd-af-actions">' +
				'<button type="submit" class="zd-btn-primary">保存到路由器</button>' +
				'<button type="button" class="zd-btn-ghost" data-dact="clear-alias">恢复默认</button>' +
				'<button type="button" class="zd-btn-ghost" data-dact="cancel-rename">取消</button>' +
				'</div>' +
				'</form>';
		}

		// Experience score card
		html += '' +
			'<div class="zd-exp-card is-' + exp.tier + '">' +
			scoreRingSvg(exp.score, exp.tier) +
			'<div class="zd-exp-copy">' +
			'<div class="zd-exp-title">连接体验：' + zfmt.escHtml(exp.label) + '</div>' +
			'<div class="zd-exp-reason">' + zfmt.escHtml(exp.reason) + '</div>' +
			'</div>' +
			'</div>';

		// Dual mini sparkline cards
		html += '<div class="zd-dcharts">';
		if (c.type === 'wifi') {
			var sg = zfmt.signalClass(c.signal_dbm);
			html += '' +
				'<div class="zd-dchart-box">' +
				'<div class="zd-dchart-k">无线信号</div>' +
				'<div class="zd-dchart-v is-' + sg.tier + '">' + (c.signal_dbm != null ? (c.signal_dbm + ' dBm') : '--') + '</div>' +
				'<div class="zd-dchart-sub">' + zfmt.escHtml(sg.label + (sigRange ? ' · ' + sigRange : '')) + '</div>' +
				zcharts.renderSignalSparkline(c._sigHist) +
				'</div>';
		} else {
			html += '' +
				'<div class="zd-dchart-box">' +
				'<div class="zd-dchart-k">物理网口</div>' +
				'<div class="zd-dchart-v is-ok">' + zfmt.escHtml(c.port_label || 'LAN') + '</div>' +
				'<div class="zd-dchart-sub">' + zfmt.escHtml(c.shared_port ? '共享网口（下级交换机/AP）' : ('协商 ' + zfmt.fmtLinkSpeed(c.port_speed))) + '</div>' +
				'</div>';
		}
		html += '' +
			'<div class="zd-dchart-box">' +
			'<div class="zd-dchart-k">实时吞吐</div>' +
			'<div class="zd-dchart-v">' + zfmt.escHtml(zfmt.fmtRate(c._rateTotal, unit)) + '</div>' +
			'<div class="zd-dchart-sub">↓ ' + zfmt.escHtml(zfmt.fmtRate(c._rateDown, unit)) + ' · ↑ ' + zfmt.escHtml(zfmt.fmtRate(c._rateUp, unit)) + '</div>' +
			zcharts.renderMiniRateSparkline(c._rateHist, [], unit, 'var(--zd-accent)') +
			'</div>' +
			'</div>';

		// Link section
		html += '<div class="zd-dsec-title">链路规格</div><div class="zd-dsec">';
		if (c.type === 'wifi') {
			html += specRow('下发速率 (路由 → 终端)', (c.tx_rate_mbps ? c.tx_rate_mbps.toFixed(1) + ' Mbps' : '--') + (c.tx_width_mhz ? ' · ' + c.tx_width_mhz + ' MHz' : '') + (c.tx_mcs ? ' · ' + c.tx_mcs : ''));
			html += specRow('回传速率 (终端 → 路由)', (c.rx_rate_mbps ? c.rx_rate_mbps.toFixed(1) + ' Mbps' : '--') + (c.rx_width_mhz ? ' · ' + c.rx_width_mhz + ' MHz' : '') + (c.rx_mcs ? ' · ' + c.rx_mcs : ''));
			html += specRow('无线代际', c.generation || '--');
			html += specRow('底噪 / 信噪比 (SNR)', (c.noise_dbm != null ? c.noise_dbm + ' dBm' : '--') + ' · ' + snr);
			html += specRow('特性支持', c.wmm ? 'WMM/QoS' : '标准');
		} else {
			html += specRow('归属网口', (c.port_label || 'LAN') + (c.port ? ' (' + c.port + ')' : ''));
			html += specRow('链路速率', c.port_speed ? zfmt.fmtLinkSpeed(c.port_speed) : '--');
			html += specRow('端口拓扑', c.shared_port ? '多设备共享此物理口' : '独占此物理口');
		}
		html += '</div>';

		// Connection section
		html += '<div class="zd-dsec-title">连接信息</div><div class="zd-dsec">';
		html += specRow('IPv4 地址', c.ip || '--');
		if (c.ipv6 && c.ipv6.length)
			html += specRow('IPv6 地址', c.ipv6.join(', '));
		html += specRow('活跃连接数 (Conntrack)', (c.conns || 0) + ' 条', (c.conns || 0) >= 300 ? 'warn' : '');
		html += specRow('上网状态', c.blocked ? '已暂停上网 (fw4 MAC 拦截)' : '正常放行', c.blocked ? 'bad' : 'ok');
		if (c.type === 'wifi') {
			html += specRow('接入 SSID', (c.ssid || '--') + ' (' + (c.band || 'Wi-Fi') + ')');
			html += specRow('射频接口', (c.radio || '--') + (c.ifname ? ' · ' + c.ifname : ''));
			html += specRow('已关联时长', c.connected_sec ? zfmt.fmtUptime(c.connected_sec) : '--');
			html += specRow('最近活跃', zfmt.fmtInactive(c.inactive_ms));
		} else {
			html += specRow('DHCP 主机名', c.dhcp_name || '--');
		}
		html += '</div>';

		// Traffic section
		html += '<div class="zd-dsec-title">累计流量与帧质量</div><div class="zd-dsec">';
		html += specRow('累计下载 (↓)', zfmt.fmtBytes(c.tx_bytes));
		html += specRow('累计上传 (↑)', zfmt.fmtBytes(c.rx_bytes));
		if (c.type === 'wifi') {
			html += specRow('发送帧 / 重传 / 丢帧', pkts + ' 帧 · 重传 ' + retryPct + ' · 丢帧 ' + failPct, (pkts >= 100 && (c.tx_failed / pkts) > 0.03) ? 'bad' : '');
		}
		html += '</div></div>';
		return html;
	}

	function renderDevice(data, derived) {
		var sys = data.system || {};
		var th = data.thermal || {};
		var sv = data.services || {};
		var caps = data.capabilities || {};
		var mem = sys.mem || {};
		var disk = sys.disk || {};

		var html = headerHtml(sys.model || 'ZWRT 硬件中枢', (sys.hostname || 'ZWRT') + ' · ' + (sys.board_name || sys.arch || ''), 'router');
		html += '<div class="zd-drawer-body">';

		// Enlarged CNC Digital Twin preview (Scheme A payoff!)
		html += '<div class="zd-drawer-twin-wrap">' + ztopo.buildHardwareTwinVisual(data, state.opts.imgUrl || '', true) + '</div>';

		// Thermal breakdown
		html += '<div class="zd-dsec-title">多温区传感器与散热</div><div class="zd-dsec">';
		if (derived.thermalZones.length) {
			for (var z = 0; z < derived.thermalZones.length; z++) {
				var zn = derived.thermalZones[z];
				var tone = zn.c >= 78 ? 'bad' : (zn.c >= 65 ? 'warn' : 'ok');
				var barPct = Math.min(100, Math.max(8, Math.round((zn.c / 95) * 100)));
				html += '' +
					'<div class="zd-tbar-row">' +
					'<div class="zd-tbar-head"><span>' + zfmt.escHtml(zn.label) + '</span><strong class="is-' + tone + '">' + zn.c.toFixed(1) + ' °C</strong></div>' +
					'<div class="zd-tbar-track"><i class="is-' + tone + '" style="width:' + barPct + '%"></i></div>' +
					'</div>';
			}
		} else {
			html += '<div class="zd-muted-note">当前硬件未暴露温度传感器</div>';
		}
		if (th.has_fan) {
			html += specRow('风扇占空比 / 转速', (th.fan_pct != null ? th.fan_pct + '%' : '--') + (th.fan_rpm != null ? (' · ' + th.fan_rpm + ' RPM') : ''));
			html += specRow('温控模式 / 守护进程', (th.fan_mode_cn || th.fan_mode) + ' · ' + (th.fan_daemon ? '运行中' : '未运行'), th.fan_daemon ? 'ok' : 'warn');
		}
		html += '</div>';

		if (caps.fan) {
			html += '<div class="zd-dact-bar"><a class="zd-dact-link" href="' + L.url(caps.fan_path) + '">前往温控风扇控制中心 ›</a></div>';
		}

		// Hardware & System specs
		html += '<div class="zd-dsec-title">系统与固件规格</div><div class="zd-dsec">';
		html += specRow('管理地址 (LAN)', sys.lan_ip || '--');
		html += specRow('运行时长', zfmt.fmtUptime(sys.uptime));
		html += specRow('CPU 占用 / 核心', derived.cpuPct + '% · ' + ((sys.cpu && sys.cpu.cores) || 1) + ' 核 · 负载 ' + (sys.load || []).join(' / '));
		html += specRow('内存使用', zfmt.fmtBytes((mem.used_kb || 0) * 1024) + ' / ' + zfmt.fmtBytes((mem.total_kb || 0) * 1024) + ' (' + (mem.used_pct || 0) + '%)');
		html += specRow('存储 (' + (disk.mount || '/') + ')', zfmt.fmtBytes((disk.used_kb || 0) * 1024) + ' / ' + zfmt.fmtBytes((disk.total_kb || 0) * 1024) + ' (' + (disk.used_pct || 0) + '%)');
		html += specRow('TurboACC / TCP', zfmt.fmtFastpath(sv) + ' · ' + String(sv.tcpcca || 'cubic').toUpperCase());
		if (data.conntrack && data.conntrack.max > 0) {
			var ctPct = Math.round((Number(data.conntrack.count || 0) / Number(data.conntrack.max)) * 100);
			html += specRow('连接跟踪 (Conntrack)', (data.conntrack.count || 0) + ' / ' + data.conntrack.max + ' (' + ctPct + '%)', ctPct >= 80 ? 'warn' : 'ok');
		}
		html += specRow('内核 / 架构', (sys.kernel || '--') + ' · ' + (sys.arch || '--'));
		if (sys.build_tag)
			html += specRow('固件构建标签', sys.build_tag);
		html += '</div>';

		html += '<div class="zd-dact-bar">';
		if (caps.ota) html += '<a class="zd-dact-link" href="' + L.url(caps.ota_path) + '">在线 OTA 升级 ›</a>';
		if (caps.turboacc) html += '<a class="zd-dact-link" href="' + L.url(caps.turboacc_path) + '">TurboACC 加速 ›</a>';
		html += '</div></div>';
		return html;
	}

	function renderUplink5g(data, derived) {
		var fm = data.fm350 || {};
		var unit = state.opts.unit || 'bits';
		var html = headerHtml('5G NR 蜂窝上行', (fm.operator || 'FM350-GL') + ' · ' + (fm.iface || 'eth2'), 'router');
		html += '<div class="zd-drawer-body">';
		html += '<div class="zd-dact-bar"><a class="zd-dact-link" href="' + L.url('admin/modem/fm350/overview') + '">前往 5G 模组设置 ›</a></div>';

		html += '<div class="zd-dsec-title">实时蜂窝射频</div><div class="zd-dsec">';
		html += specRow('拨号状态', fm.active ? '在线已激活' : (fm.available ? '未激活' : '未就绪'), fm.active ? 'ok' : 'warn');
		html += specRow('运营商 / 制式', (fm.operator || '--') + ' · ' + (fm.rat || '--'));
		html += specRow('频段 / 带宽', (fm.band || '--') + (fm.bandwidth ? ' · ' + fm.bandwidth : ''));
		html += specRow('综合信号评级', (fm.overall_grade || '--') + (fm.overall != null ? (' (' + fm.overall + ')') : ''));
		html += specRow('RSRP / SINR / RSRQ', (fm.rsrp != null ? fm.rsrp + ' dBm' : '--') + ' / ' + (fm.sinr != null ? fm.sinr + ' dB' : '--') + ' / ' + (fm.rsrq != null ? fm.rsrq + ' dB' : '--'));
		html += specRow('模组温度', fm.modem_c != null ? (Number(fm.modem_c).toFixed(1) + ' °C') : '--');
		html += '</div>';

		html += '<div class="zd-dsec-title">承载与物理总线</div><div class="zd-dsec">';
		html += specRow('IPv4 / APN', (fm.ipv4 || '--') + (fm.apn ? ' · ' + fm.apn : ''));
		html += specRow('USB 链路 / LPM', (fm.usb_speed ? fm.usb_speed + ' Mbps' : '--') + (fm.usb_lpm ? ' · LPM=' + fm.usb_lpm : ''));
		html += specRow('实时速率', '↓ ' + zfmt.fmtRate(derived.fmRate.rx, unit) + ' · ↑ ' + zfmt.fmtRate(derived.fmRate.tx, unit));
		html += specRow('累计流量', '↓ ' + zfmt.fmtBytes(fm.rx_bytes) + ' · ↑ ' + zfmt.fmtBytes(fm.tx_bytes));
		html += specRow('收发错包', (fm.rx_errors || 0) + ' / ' + (fm.tx_errors || 0), ((fm.rx_errors || 0) + (fm.tx_errors || 0)) > 0 ? 'warn' : 'ok');
		if (fm.firmware)
			html += specRow('基带固件', fm.firmware);
		html += '</div></div>';
		return html;
	}

	function renderUplinkWan(data, derived) {
		var wn = data.wan || {};
		var wn6 = data.wan6 || {};
		var unit = state.opts.unit || 'bits';
		var html = headerHtml('WAN 有线上行', (wn.iface || 'wan').toUpperCase() + (wn.proto ? ' · ' + wn.proto.toUpperCase() : ''), 'router');
		html += '<div class="zd-drawer-body">';
		html += '<div class="zd-dact-bar"><a class="zd-dact-link" href="' + L.url('admin/network/network') + '">前往接口配置 ›</a></div>';
		html += '<div class="zd-dsec-title">链路状态</div><div class="zd-dsec">';
		html += specRow('状态', wn.up ? '在线连通' : '断开', wn.up ? 'ok' : 'bad');
		html += specRow('接口设备', wn.iface || '--');
		html += specRow('协议', wn.proto ? wn.proto.toUpperCase() : '--');
		html += specRow('IPv4 地址', wn.ipv4 || '--');
		html += specRow('默认网关', wn.gateway || '--');
		html += specRow('上游 DNS', (wn.dns && wn.dns.length) ? wn.dns.join(', ') : '--');
		if (wn6.up || wn6.ip6 || wn6.prefix) {
			html += specRow('IPv6 状态', wn6.up ? ('已连通' + (wn6.proto ? ' · ' + wn6.proto.toUpperCase() : '')) : '未连接', wn6.up ? 'ok' : 'muted');
			if (wn6.ip6) html += specRow('IPv6 地址', wn6.ip6);
			if (wn6.prefix) html += specRow('IPv6 前缀 (PD)', wn6.prefix);
			if (wn6.dns6 && wn6.dns6.length) html += specRow('IPv6 DNS', wn6.dns6.join(', '));
		}
		html += specRow('实时速率', '↓ ' + zfmt.fmtRate(derived.wanRate.rx, unit) + ' · ↑ ' + zfmt.fmtRate(derived.wanRate.tx, unit));
		html += specRow('累计流量', '↓ ' + zfmt.fmtBytes(wn.rx_bytes) + ' · ↑ ' + zfmt.fmtBytes(wn.tx_bytes));
		html += specRow('收发错包', (wn.rx_errors || 0) + ' / ' + (wn.tx_errors || 0), ((wn.rx_errors || 0) + (wn.tx_errors || 0)) > 0 ? 'warn' : 'ok');
		html += '</div></div>';
		return html;
	}

	function renderRadio(data, derived) {
		var radios = (data.wifi && data.wifi.radios) || [];
		var r = null;
		for (var i = 0; i < radios.length; i++) {
			if (radios[i].device === state.id) { r = radios[i]; break; }
		}
		if (!r) return headerHtml('射频未找到', state.id, 'router');
		var unit = state.opts.unit || 'bits';
		var rRate = derived.radioRate[r.device] || { rx: 0, tx: 0 };
		var onRadio = (derived.clients || []).filter(function(c) { return c.type === 'wifi' && c.radio === r.device; });

		var html = headerHtml(r.band + ' 无线射频', r.device + ' · ' + (r.generation || 'Wi-Fi'), 'router');
		html += '<div class="zd-drawer-body">';
		html += '<div class="zd-dact-bar"><a class="zd-dact-link" href="' + L.url('admin/network/wireless') + '">前往无线配置 ›</a></div>';

		html += '<div class="zd-drawer-spec-bar">' + zcharts.renderSpectrumBar(r) + '</div>';

		html += '<div class="zd-dsec-title">射频参数</div><div class="zd-dsec">';
		html += specRow('运行状态', r.disabled ? '手动关闭' : (r.up ? '运行中' : '未拉起'), r.up ? 'ok' : 'warn');
		html += specRow('信道 / 频宽', (r.channel ? 'Ch ' + r.channel : '自动') + ' · ' + r.width_mhz + ' MHz' + (r.freq_mhz ? ' (' + r.freq_mhz + ' MHz)' : ''));
		html += specRow('发射功率 / 底噪', (r.txpower_dbm != null ? r.txpower_dbm + ' dBm' : '--') + ' · ' + (r.noise_dbm != null ? r.noise_dbm + ' dBm' : '--'));
		html += specRow('实时吞吐', '↓ ' + zfmt.fmtRate(rRate.rx, unit) + ' · ↑ ' + zfmt.fmtRate(rRate.tx, unit));
		html += '</div>';

		html += '<div class="zd-dsec-title">SSID 列表 (' + (r.ifaces || []).length + ')</div><div class="zd-dsec">';
		for (var f = 0; f < (r.ifaces || []).length; f++) {
			var vif = r.ifaces[f];
			var em = zfmt.encryptionMeta(vif.encryption);
			html += specRow(vif.ssid || '(隐藏)', em.label + ' · ' + (vif.clients_count || 0) + ' 台', em.weak ? 'warn' : 'ok');
		}
		html += '</div>';

		html += '<div class="zd-dsec-title">已关联终端 (' + onRadio.length + ')</div><div class="zd-dlist">';
		if (!onRadio.length) {
			html += '<div class="zd-muted-note">当前无在线终端</div>';
		} else {
			for (var c = 0; c < onRadio.length; c++) {
				var cl = onRadio[c];
				var sg = zfmt.signalClass(cl.signal_dbm);
				html += '<button type="button" class="zd-dlist-item" data-jump-client="' + zfmt.escHtml(cl.mac) + '">' +
					'<span class="zd-dlist-name">' + zfmt.escHtml(cl._id.name) + '</span>' +
					'<span class="zd-dlist-meta is-' + sg.tier + '">' + (cl.signal_dbm != null ? cl.signal_dbm + ' dBm' : '--') + ' · ' + zfmt.escHtml(cl.generation) + ' ›</span>' +
					'</button>';
			}
		}
		html += '</div></div>';
		return html;
	}

	function renderPort(data, derived) {
		var ports = data.ports || [];
		var p = null;
		for (var i = 0; i < ports.length; i++) {
			if (ports[i].dev === state.id) { p = ports[i]; break; }
		}
		if (!p) return headerHtml('物理口未找到', state.id, 'router');
		var unit = state.opts.unit || 'bits';
		var pr = derived.portRate[p.dev] || { rx: 0, tx: 0 };
		var hosts = (derived.clients || []).filter(function(c) { return c.type === 'wired' && c.port === p.dev; });
		var errTotal = Number(p.rx_errors || 0) + Number(p.tx_errors || 0) + Number(p.rx_dropped || 0) + Number(p.tx_dropped || 0);

		var html = headerHtml(p.label, 'Linux 接口: ' + p.dev + (p.role === 'wan' ? ' · WAN' : ' · LAN'), 'router');
		html += '<div class="zd-drawer-body">';
		html += '<div class="zd-dsec-title">端口遥测</div><div class="zd-dsec">';
		html += specRow('链路状态', p.up ? '已连接' : '未插网线', p.up ? 'ok' : 'muted');
		html += specRow('协商速率 / 双工', p.up ? (zfmt.fmtLinkSpeed(p.speed) + (p.duplex ? ' · ' + p.duplex.toUpperCase() : '')) : '--');
		html += specRow('实时吞吐', '↓ ' + zfmt.fmtRate(pr.rx, unit) + ' · ↑ ' + zfmt.fmtRate(pr.tx, unit));
		html += specRow('累计收发', '↓ ' + zfmt.fmtBytes(p.role === 'wan' ? p.rx_bytes : p.tx_bytes) + ' · ↑ ' + zfmt.fmtBytes(p.role === 'wan' ? p.tx_bytes : p.rx_bytes));
		html += specRow('错误 / 丢包计数', 'RX err ' + (p.rx_errors || 0) + ' · TX err ' + (p.tx_errors || 0) + ' · drop ' + ((p.rx_dropped || 0) + (p.tx_dropped || 0)), errTotal > 0 ? 'bad' : 'ok');
		html += '</div>';

		html += '<div class="zd-dsec-title">端口下挂载终端 (' + hosts.length + ')</div><div class="zd-dlist">';
		if (!hosts.length) {
			html += '<div class="zd-muted-note">网桥 FDB 暂未发现此口下有活跃有线终端</div>';
		} else {
			for (var h = 0; h < hosts.length; h++) {
				var cl = hosts[h];
				html += '<button type="button" class="zd-dlist-item" data-jump-client="' + zfmt.escHtml(cl.mac) + '">' +
					'<span class="zd-dlist-name">' + zfmt.escHtml(cl._id.name) + '</span>' +
					'<span class="zd-dlist-meta">' + zfmt.escHtml(cl.ip || cl.mac.toUpperCase()) + ' ›</span>' +
					'</button>';
			}
		}
		html += '</div></div>';
		return html;
	}

	function headerHtml(title, sub, iconKind, rawSub) {
		return '' +
			'<div class="zd-drawer-head">' +
			'<div class="zd-drawer-ico">' + zfmt.deviceIconSvg(iconKind) + '</div>' +
			'<div class="zd-drawer-titles">' +
			'<div class="zd-drawer-title">' + zfmt.escHtml(title) + '</div>' +
			'<div class="zd-drawer-sub">' + (rawSub ? sub : zfmt.escHtml(sub)) + '</div>' +
			'</div>' +
			'<button type="button" class="zd-drawer-close" data-dact="close" aria-label="关闭">✕</button>' +
			'</div>';
	}

	function render() {
		var data = state.lastData;
		var derived = state.lastDerived;
		if (!data || !derived) return;

		destroyTwinTilt();

		if (state.kind === 'client') panel.innerHTML = renderClient(data, derived);
		else if (state.kind === 'device') panel.innerHTML = renderDevice(data, derived);
		else if (state.kind === 'uplink_5g') panel.innerHTML = renderUplink5g(data, derived);
		else if (state.kind === 'uplink_wan') panel.innerHTML = renderUplinkWan(data, derived);
		else if (state.kind === 'radio') panel.innerHTML = renderRadio(data, derived);
		else if (state.kind === 'port') panel.innerHTML = renderPort(data, derived);

		if (state.kind === 'device') {
			var lgFrame = panel.querySelector('.zd-cnc-frame-lg');
			if (lgFrame)
				twinTilt = zmotion.bindTilt(lgFrame, { maxDeg: 3, disabled: !!(state.opts && state.opts.lowPower) });
		}

		var closeBtn = panel.querySelector('[data-dact="close"]');
		if (closeBtn) closeBtn.addEventListener('click', close);

		var toggleBtn = panel.querySelector('[data-dact="toggle-rename"]');
		if (toggleBtn) {
			toggleBtn.addEventListener('click', function() {
				state.editingAlias = !state.editingAlias;
				var cl = (state.lastDerived.clients || []).filter(function(x) { return x.mac === state.id; })[0];
				state.draftIcon = (cl && cl.icon) || 'auto';
				render();
				var inp = panel.querySelector('.zd-af-input');
				if (inp) inp.focus();
			});
		}

		var wolBtn = panel.querySelector('[data-dact="wol"]');
		if (wolBtn) {
			wolBtn.addEventListener('click', function() {
				if (!callbacks || !callbacks.onWol) return;
				var msgEl = panel.querySelector('[data-zd-wol-msg]');
				wolBtn.disabled = true;
				wolBtn.textContent = '发送中…';
				callbacks.onWol(state.id).then(function(res) {
					wolBtn.disabled = false;
					wolBtn.textContent = '⚡ 唤醒 (WoL)';
					if (msgEl) {
						msgEl.style.display = 'block';
						if (res && res.ok) {
							msgEl.className = 'zd-wol-msg is-ok';
							msgEl.textContent = '✓ 已发送唤醒包至 ' + state.id.toUpperCase() + (res.method ? ' (' + res.method + ')' : '');
						} else {
							msgEl.className = 'zd-wol-msg is-err';
							msgEl.textContent = '✗ ' + ((res && (res.message || res.error)) || '发送失败');
						}
					}
				}, function(err) {
					wolBtn.disabled = false;
					wolBtn.textContent = '⚡ 唤醒 (WoL)';
					if (msgEl) {
						msgEl.style.display = 'block';
						msgEl.className = 'zd-wol-msg is-err';
						msgEl.textContent = '✗ ' + ((err && err.message) || '发送失败');
					}
				});
			});
		}

		var blockBtn = panel.querySelector('[data-dact="block-toggle"]');
		if (blockBtn) {
			blockBtn.addEventListener('click', function() {
				if (!callbacks || !callbacks.onBlockClient) return;
				var currentlyBlocked = blockBtn.getAttribute('data-blocked') === '1';
				var wantBlock = !currentlyBlocked;
				var msgEl = panel.querySelector('[data-zd-wol-msg]');
				blockBtn.disabled = true;
				blockBtn.textContent = wantBlock ? '暂停中…' : '恢复中…';
				callbacks.onBlockClient(state.id, wantBlock).then(function(res) {
					blockBtn.disabled = false;
					if (msgEl) {
						msgEl.style.display = 'block';
						if (res && res.ok) {
							msgEl.className = 'zd-wol-msg is-ok';
							msgEl.textContent = wantBlock
								? ('✓ 已暂停 ' + state.id.toUpperCase() + ' 上网（防火墙规则热生效）')
								: ('✓ 已恢复 ' + state.id.toUpperCase() + ' 正常上网');
						} else {
							msgEl.className = 'zd-wol-msg is-err';
							msgEl.textContent = '✗ ' + ((res && (res.message || res.error)) || '操作失败');
						}
					}
				}, function(err) {
					blockBtn.disabled = false;
					blockBtn.textContent = currentlyBlocked ? '▶ 恢复上网' : '⏸ 暂停上网';
					if (msgEl) {
						msgEl.style.display = 'block';
						msgEl.className = 'zd-wol-msg is-err';
						msgEl.textContent = '✗ ' + ((err && err.message) || '操作失败');
					}
				});
			});
		}

		var kickBtn = panel.querySelector('[data-dact="kick"]');
		if (kickBtn) {
			kickBtn.addEventListener('click', function() {
				if (!callbacks || !callbacks.onKickClient) return;
				var iface = kickBtn.getAttribute('data-kick-iface') || '';
				var msgEl = panel.querySelector('[data-zd-wol-msg]');
				kickBtn.disabled = true;
				kickBtn.textContent = '断开中…';
				callbacks.onKickClient(state.id, iface).then(function(res) {
					kickBtn.disabled = false;
					kickBtn.textContent = '✕ 踢下线';
					if (msgEl) {
						msgEl.style.display = 'block';
						if (res && res.ok) {
							msgEl.className = 'zd-wol-msg is-ok';
							msgEl.textContent = '✓ 已强制断开 ' + state.id.toUpperCase() + '（30 秒内拒绝重连）';
						} else {
							msgEl.className = 'zd-wol-msg is-err';
							msgEl.textContent = '✗ ' + ((res && (res.message || res.error)) || '断开失败');
						}
					}
				}, function(err) {
					kickBtn.disabled = false;
					kickBtn.textContent = '✕ 踢下线';
					if (msgEl) {
						msgEl.style.display = 'block';
						msgEl.className = 'zd-wol-msg is-err';
						msgEl.textContent = '✗ ' + ((err && err.message) || '断开失败');
					}
				});
			});
		}

		var cancelBtn = panel.querySelector('[data-dact="cancel-rename"]');
		if (cancelBtn) {
			cancelBtn.addEventListener('click', function() {
				state.editingAlias = false;
				render();
			});
		}

		var clearBtn = panel.querySelector('[data-dact="clear-alias"]');
		if (clearBtn) {
			clearBtn.addEventListener('click', function() {
				if (callbacks && callbacks.onSaveAlias) {
					callbacks.onSaveAlias({ mac: state.id, name: '', icon: 'auto', ignore_signal_warn: false }).then(function() {
						state.editingAlias = false;
					});
				}
			});
		}

		var iconBtns = panel.querySelectorAll('[data-pick-icon]');
		for (var b = 0; b < iconBtns.length; b++) {
			iconBtns[b].addEventListener('click', function() {
				state.draftIcon = this.getAttribute('data-pick-icon') || 'auto';
				for (var x = 0; x < iconBtns.length; x++)
					iconBtns[x].classList.toggle('is-active', iconBtns[x] === this);
			});
		}

		var form = panel.querySelector('.zd-alias-form');
		if (form) {
			form.addEventListener('submit', function(ev) {
				ev.preventDefault();
				var nameVal = (form.querySelector('input[name="alias_name"]') || {}).value || '';
				var ign = !!(form.querySelector('input[name="ignore_warn"]') || {}).checked;
				var submitBtn = form.querySelector('.zd-btn-primary');
				if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '保存中…'; }
				if (callbacks && callbacks.onSaveAlias) {
					callbacks.onSaveAlias({
						mac: state.id,
						name: nameVal.trim(),
						icon: state.draftIcon || 'auto',
						ignore_signal_warn: ign
					}).then(function() {
						state.editingAlias = false;
					}, function() {
						if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '保存失败，重试'; }
					});
				}
			});
		}

		var jumpBtns = panel.querySelectorAll('[data-jump-client]');
		for (var j = 0; j < jumpBtns.length; j++) {
			jumpBtns[j].addEventListener('click', function() {
				var mac = this.getAttribute('data-jump-client');
				if (mac) open('client', mac, state.lastData, state.lastDerived, state.opts);
			});
		}
	}

	return {
		open: open,
		update: update,
		close: close,
		destroy: function() {
			destroyTwinTilt();
			document.removeEventListener('keydown', onKeyDown);
		}
	};
}

return baseclass.extend({
	createDrawer: createDrawer
});
