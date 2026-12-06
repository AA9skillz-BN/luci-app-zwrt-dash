'use strict';

import { readfile, popen, access, lsdir } from 'fs';
import { cursor } from 'uci';

const SYSROOT = getenv('ZWRT_DASH_SYSROOT') || '';

function sp(p) {
	return SYSROOT ? (SYSROOT + p) : p;
}

function trimStr(s) {
	return s ? trim(s) : '';
}

function readNum(path) {
	let raw = readfile(sp(path));
	if (raw == null)
		return null;
	let t = trim(raw);
	if (!length(t) || !match(t, /^-?\d+$/))
		return null;
	return int(t);
}

function runCmd(cmd) {
	let fd = popen(cmd, 'r');
	if (!fd)
		return '';
	let out = fd.read('all') || '';
	fd.close();
	return out;
}

function readMemInfo() {
	let raw = readfile(sp('/proc/meminfo')) || '';
	let info = {};
	for (let line in split(raw, '\n')) {
		let m = match(line, /^(\w+):\s+(\d+)/);
		if (m)
			info[m[1]] = int(m[2]);
	}
	let total = info.MemTotal || 0;
	let avail = info.MemAvailable != null ? info.MemAvailable : ((info.MemFree || 0) + (info.Buffers || 0) + (info.Cached || 0));
	let used = total > avail ? total - avail : 0;
	return {
		total_kb: total,
		avail_kb: avail,
		used_kb: used,
		used_pct: total > 0 ? int((used * 100) / total) : 0
	};
}

function readCpuStat() {
	let raw = readfile(sp('/proc/stat')) || '';
	let first = split(raw, '\n')[0] || '';
	let parts = split(replace(trim(first), /\s+/g, ' '), ' ');
	if (parts[0] != 'cpu' || length(parts) < 5)
		return { total: 0, idle: 0 };
	let total = 0;
	for (let i = 1; i < length(parts); i++)
		total += int(parts[i]);
	let idle = int(parts[4]) + (length(parts) > 5 ? int(parts[5]) : 0);
	return { total, idle };
}

function readDiskOverlay() {
	let mount = access(sp('/overlay')) != null ? '/overlay' : '/';
	let target = SYSROOT ? sp('/') : mount;
	let out = runCmd(`df -Pk ${target} 2>/dev/null || df -Pk / 2>/dev/null`);
	let lines = split(trimStr(out), '\n');
	if (length(lines) < 2)
		return { mount, total_kb: 0, used_kb: 0, avail_kb: 0, used_pct: 0 };
	let cols = split(replace(trim(lines[1]), /\s+/g, ' '), ' ');
	let total = int(cols[1] || 0);
	let used = int(cols[2] || 0);
	let avail = int(cols[3] || 0);
	return {
		mount,
		total_kb: total,
		used_kb: used,
		avail_kb: avail,
		used_pct: total > 0 ? int((used * 100) / total) : 0
	};
}

function readThermalAndFan() {
	let cpu_c = null;
	let wifi_c = null;
	let phy_c = null;
	let nvme_c = null;

	let tzs = lsdir(sp('/sys/class/thermal')) || [];
	for (let tz in tzs) {
		if (!match(tz, /^thermal_zone\d+$/))
			continue;
		let t = readNum(`/sys/class/thermal/${tz}/temp`);
		if (t == null || t <= 0)
			continue;
		let deg = t > 1000 ? (t / 1000.0) : (t * 1.0);
		let ztype = lc(trimStr(readfile(sp(`/sys/class/thermal/${tz}/type`))));
		if (cpu_c == null || index(ztype, 'cpu') >= 0 || index(ztype, 'x86_pkg') >= 0 || index(ztype, 'soc') >= 0)
			cpu_c = deg;
	}

	let hwmons = lsdir(sp('/sys/class/hwmon')) || [];
	for (let hw in hwmons) {
		if (!match(hw, /^hwmon\d+$/))
			continue;
		let base = `/sys/class/hwmon/${hw}`;
		let name = lc(trimStr(readfile(sp(`${base}/name`))));
		if (!name)
			continue;
		let t = readNum(`${base}/temp1_input`);
		if (t != null && t > 0) {
			let deg = t / 1000.0;
			if (index(name, 'mt79') >= 0 || index(name, 'ath1') >= 0 || index(name, 'iwlwifi') >= 0) {
				if (wifi_c == null || deg > wifi_c)
					wifi_c = deg;
			} else if (index(name, 'mdio') >= 0 || index(name, 'phy') >= 0 || index(name, 'r8169') >= 0 || index(name, 'igc') >= 0) {
				if (phy_c == null || deg > phy_c)
					phy_c = deg;
			} else if (index(name, 'nvme') >= 0) {
				if (nvme_c == null || deg > nvme_c)
					nvme_c = deg;
			} else if (cpu_c == null && (index(name, 'cpu') >= 0 || index(name, 'coretemp') >= 0 || index(name, 'k10temp') >= 0 || index(name, 'soc') >= 0 || index(name, 'acpitz') >= 0)) {
				cpu_c = deg;
			}
		}
	}

	let has_zwrt_fan = access(sp('/usr/bin/zwrt-fanctl'), 'x') != null;
	let has_legacy_fan = access(sp('/usr/bin/airpi-fanctl'), 'x') != null;
	let has_fan = has_zwrt_fan || has_legacy_fan;
	let pwm = null;
	let fan_mode = 'auto';
	let fan_mode_cn = '智能';
	let fan_daemon = false;

	if (!SYSROOT && has_zwrt_fan) {
		let jraw = runCmd('/usr/bin/zwrt-fanctl status --json 2>/dev/null');
		try {
			let jst = json(jraw);
			if (jst && jst.fan) {
				if (jst.fan.duty != null)
					pwm = int(jst.fan.duty);
				fan_mode = jst.fan.mode_effective || (jst.config && jst.config.mode) || 'auto';
				fan_mode_cn = (fan_mode == 'auto') ? '智能' : (fan_mode == 'manual' ? '手动' : (fan_mode == 'crit_guard' ? '高温守护' : (fan_mode == 'selftest' ? '自检' : '兜底')));
				fan_daemon = !!jst.daemon_running;
			}
		} catch (e) {}
	} else if (!SYSROOT && has_legacy_fan) {
		let fout = runCmd('/usr/bin/airpi-fanctl status 2>/dev/null');
		for (let line in split(fout, '\n')) {
			let kv = split(trim(line), '=');
			if (length(kv) != 2)
				continue;
			if (kv[0] == 'fanspd' && kv[1] != 'na')
				pwm = int(kv[1]);
			else if (kv[0] == 'mode')
				fan_mode = kv[1];
			else if (kv[0] == 'mode_cn')
				fan_mode_cn = kv[1];
			else if (kv[0] == 'daemon')
				fan_daemon = (kv[1] == '1');
		}
	}

	if (pwm == null) {
		for (let hw in hwmons) {
			if (!match(hw, /^hwmon\d+$/))
				continue;
			let v = readNum(`/sys/class/hwmon/${hw}/pwm1`);
			if (v != null && v >= 0 && v <= 255) {
				pwm = v;
				has_fan = true;
				break;
			}
		}
	}

	return {
		cpu_c,
		wifi_c,
		phy_c,
		nvme_c,
		has_fan,
		fan_pwm: pwm,
		fan_pct: pwm != null ? int((pwm * 100 + 127) / 255) : null,
		fan_mode,
		fan_mode_cn,
		fan_daemon
	};
}

function detectDefaultRouteIface() {
	let raw = readfile(sp('/proc/net/route')) || '';
	for (let line in split(raw, '\n')) {
		let cols = split(replace(trim(line), /\s+/g, ' '), ' ');
		if (length(cols) >= 2 && cols[1] == '00000000' && cols[0] != 'Iface')
			return cols[0];
	}
	return '';
}

function readWanSummary(preferredDev) {
	let iface = preferredDev || '';
	let up = false;
	let proto = '';
	let ipv4 = '';
	let gateway = '';
	if (!SYSROOT) {
		let raw = runCmd('ubus call network.interface.wan status 2>/dev/null');
		if (raw) {
			try {
				let st = json(raw);
				if (st) {
					up = !!st.up;
					proto = st.proto || '';
					if (!iface)
						iface = st.l3_device || st.device || '';
					if (st['ipv4-address'] && length(st['ipv4-address']) > 0)
						ipv4 = st['ipv4-address'][0].address || '';
					if (st.route) {
						for (let r in st.route) {
							if (r.target == '0.0.0.0' && r.nexthop) {
								gateway = r.nexthop;
								break;
							}
						}
					}
				}
			} catch (e) {}
		}
	}
	if (!iface)
		iface = detectDefaultRouteIface() || 'eth0';
	return {
		iface,
		up,
		proto,
		ipv4,
		gateway,
		rx_bytes: readNum(`/sys/class/net/${iface}/statistics/rx_bytes`) || 0,
		tx_bytes: readNum(`/sys/class/net/${iface}/statistics/tx_bytes`) || 0,
		rx_errors: readNum(`/sys/class/net/${iface}/statistics/rx_errors`) || 0,
		tx_errors: readNum(`/sys/class/net/${iface}/statistics/tx_errors`) || 0
	};
}

function readFm350(dev) {
	let res = {
		available: false,
		active: false,
		operator: '',
		rat: '',
		band: '',
		bandwidth: '',
		rsrp: null,
		rsrq: null,
		sinr: null,
		overall: null,
		overall_grade: '',
		overall_level: 0,
		apn: '',
		ipv4: '',
		modem_c: null,
		firmware: '',
		usb_speed: trimStr(readfile(sp('/sys/bus/usb/devices/2-1/speed'))),
		usb_lpm: trimStr(readfile(sp('/sys/bus/usb/devices/usb2/2-0:1.0/usb2-port1/usb3_lpm_permit'))),
		rx_bytes: readNum(`/sys/class/net/${dev}/statistics/rx_bytes`) || 0,
		tx_bytes: readNum(`/sys/class/net/${dev}/statistics/tx_bytes`) || 0,
		rx_errors: readNum(`/sys/class/net/${dev}/statistics/rx_errors`) || 0,
		tx_errors: readNum(`/sys/class/net/${dev}/statistics/tx_errors`) || 0,
		iface: dev
	};

	if (access(sp('/usr/sbin/fm350d'), 'x') == null && access(sp('/usr/bin/fm350d'), 'x') == null)
		return res;

	if (SYSROOT)
		return res;

	let raw = runCmd('timeout 3 fm350d status 2>/dev/null');
	if (raw) {
		try {
			let parsed = json(raw);
			let st = parsed && parsed.status;
			if (st) {
				res.available = true;
				let sig = st.signal || {};
				let pdp = st.pdp || {};
				let info = st.info || {};
				let tmp = st.temperature || {};
				res.active = !!pdp.active;
				res.operator = sig.operator_name || sig.operator || '';
				res.rat = sig.rat || '';
				res.band = sig.band || '';
				res.bandwidth = sig.bandwidth || '';
				res.rsrp = sig.rsrp;
				res.rsrq = sig.rsrq;
				res.sinr = sig.sinr;
				res.overall = sig.overall;
				res.overall_grade = sig.overall_grade || '';
				res.overall_level = sig.overall_level || 0;
				res.apn = pdp.apn || '';
				res.ipv4 = pdp.ipv4 || '';
				res.modem_c = tmp.modem;
				res.firmware = info.firmware || '';
			}
		} catch (e) {}
	}
	return res;
}

function readClients() {
	let raw = readfile(sp('/tmp/dhcp.leases')) || '';
	let list = [];
	for (let line in split(raw, '\n')) {
		let t = trim(line);
		if (!t)
			continue;
		let p = split(replace(t, /\s+/g, ' '), ' ');
		if (length(p) >= 4) {
			push(list, {
				mac: p[1],
				ip: p[2],
				name: (p[3] && p[3] != '*') ? p[3] : p[2]
			});
		}
	}
	return list;
}

function readWifiSummary(u) {
	let radios = [];
	try {
		u.foreach('wireless', 'wifi-iface', (s) => {
			if (s.disabled == '1')
				return;
			let dev = s.device || '';
			let band = u.get('wireless', dev, 'band') || '';
			push(radios, {
				ssid: s.ssid || '',
				band: band == '5g' ? '5 GHz' : (band == '2g' ? '2.4 GHz' : (band == '6g' ? '6 GHz' : band)),
				encryption: s.encryption || 'none'
			});
		});
	} catch (e) {}
	let stations = 0;
	if (!SYSROOT) {
		let sta_out = runCmd('for d in /sys/class/net/phy*-ap*; do [ -d "$d" ] && iw dev "${d##*/}" station dump 2>/dev/null; done | grep -c "^Station "');
		stations = int(trimStr(sta_out) || 0);
	}
	return {
		radios,
		stations
	};
}

function readPortState(dev, label) {
	if (access(sp(`/sys/class/net/${dev}`)) == null)
		return null;
	let carrier = readNum(`/sys/class/net/${dev}/carrier`);
	let speed = readNum(`/sys/class/net/${dev}/speed`);
	let oper = trimStr(readfile(sp(`/sys/class/net/${dev}/operstate`)));
	return {
		dev,
		label,
		up: carrier == 1 || oper == 'up',
		speed: (speed != null && speed > 0) ? speed : 0
	};
}

function readPhysicalPorts(boardName, modemDev) {
	let list = [];
	if (boardName == 'airpi,ap3000m') {
		for (let spec in [ ['eth0', '2.5G LAN'], ['eth1', '1G WAN'] ]) {
			let p = readPortState(spec[0], spec[1]);
			if (p)
				push(list, p);
		}
		return list;
	}

	let seen = {};
	let dsaSpecs = [
		['wan', 'WAN'], ['lan1', 'LAN1'], ['lan2', 'LAN2'], ['lan3', 'LAN3'],
		['lan4', 'LAN4'], ['lan5', 'LAN5'], ['lan6', 'LAN6']
	];
	for (let spec in dsaSpecs) {
		if (spec[0] == modemDev)
			continue;
		let p = readPortState(spec[0], spec[1]);
		if (p) {
			push(list, p);
			seen[spec[0]] = true;
		}
	}

	if (!length(list)) {
		let devs = sort(lsdir(sp('/sys/class/net')) || []);
		for (let dev in devs) {
			if (seen[dev] || dev == modemDev)
				continue;
			if (!match(dev, /^(eth|enp|eno|ens|sfp|lan|wan)[0-9a-z]*$/))
				continue;
			let label = uc(dev);
			let p = readPortState(dev, label);
			if (p) {
				push(list, p);
				seen[dev] = true;
			}
			if (length(list) >= 6)
				break;
		}
	}
	return list;
}

function readBuildTag() {
	let tag = trimStr(readfile(sp('/etc/zwrt-build.tag')));
	if (tag)
		return tag;
	tag = trimStr(readfile(sp('/etc/ap3000m-build.tag')));
	if (tag)
		return tag;
	let rel = readfile(sp('/etc/openwrt_release')) || '';
	let m = match(rel, /DISTRIB_DESCRIPTION=['"]([^'"]+)['"]/);
	if (m)
		return trimStr(m[1]);
	return '';
}

function readBoardModel() {
	let m = replace(trimStr(
		readfile(sp('/tmp/sysinfo/model')) ||
		readfile(sp('/proc/device-tree/model')) ||
		readfile(sp('/sys/class/dmi/id/product_name')) ||
		''
	), /\x00/g, '');
	return m || 'ZWRT Router';
}

const methods = {
	summary: {
		call: function() {
			let u = cursor();
			let board_name = replace(trimStr(readfile(sp('/tmp/sysinfo/board_name')) || ''), /\x00/g, '');
			let model = readBoardModel();
			let has_modem = access(sp('/usr/sbin/fm350d'), 'x') != null || access(sp('/usr/bin/fm350d'), 'x') != null;
			let has_zwrt_fan = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-fancontrol.json')) != null || access(sp('/usr/bin/zwrt-fanctl'), 'x') != null;
			let has_fan = has_zwrt_fan || access(sp('/usr/bin/airpi-fanctl'), 'x') != null;
			let fan_path = has_zwrt_fan ? 'admin/status/zwrt-fancontrol' : 'admin/status/airpi-fancontrol';
			let has_zwrt_ota = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-ota.json')) != null;
			let has_ota = has_zwrt_ota || access(sp('/usr/share/luci/menu.d/luci-app-ap3000m-ota.json')) != null;
			let ota_path = has_zwrt_ota ? 'admin/system/zwrt-ota' : 'admin/system/ap3000m-ota';
			let has_zwrt_turboacc = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-turboacc.json')) != null;
			let has_turboacc = has_zwrt_turboacc || access(sp('/usr/share/luci/menu.d/luci-app-turboacc.json')) != null;
			let turboacc_path = has_zwrt_turboacc ? 'admin/network/zwrt-turboacc' : 'admin/network/turboacc';
			let has_openbox = access(sp('/etc/init.d/openbox')) != null;
			let has_openclash = access(sp('/etc/init.d/openclash')) != null;
			let has_zwrt_theme = access(sp('/usr/share/luci/menu.d/luci-theme-zwrt.json')) != null;

			let fm_dev = has_modem ? (u.get('network', 'fm350', 'device') || 'eth2') : '';
			let wan = readWanSummary(fm_dev);
			let up_raw = trimStr(readfile(sp('/proc/uptime')));
			let load_raw = trimStr(readfile(sp('/proc/loadavg')));
			let load_parts = split(load_raw, ' ');
			let arch = trimStr(runCmd('uname -m')) || '';
			let kernel = trimStr(runCmd('uname -r')) || '';

			let openbox_running = !SYSROOT && has_openbox && trimStr(runCmd('pgrep -f "openbox-panel" >/dev/null 2>&1 && echo 1 || echo 0')) == '1';
			let openbox_tun = access(sp('/sys/class/net/openbox-tun')) != null;
			let openclash_running = !SYSROOT && has_openclash && trimStr(runCmd('pgrep -x "clash" >/dev/null 2>&1 && echo 1 || echo 0')) == '1';

			let fastpath = u.get('turboacc', 'config', 'fastpath') || 'disabled';
			let hw_offload = u.get('turboacc', 'config', 'fastpath_fo_hw') == '1';
			let tcpcca = trimStr(readfile(sp('/proc/sys/net/ipv4/tcp_congestion_control'))) || 'cubic';
			let clients = readClients();

			return {
				version: '1.0.0',
				ts: time(),
				capabilities: {
					modem: has_modem,
					fan: has_fan,
					fan_path,
					ota: has_ota,
					ota_path,
					turboacc: has_turboacc,
					turboacc_path,
					openbox: has_openbox,
					openclash: has_openclash,
					zwrt_theme: has_zwrt_theme
				},
				system: {
					hostname: trimStr(readfile(sp('/proc/sys/kernel/hostname'))) || 'ZWRT',
					board_name,
					model,
					arch,
					kernel,
					build_tag: readBuildTag(),
					uptime: int(split(up_raw, ' ')[0] || 0),
					load: [ load_parts[0] || '0.00', load_parts[1] || '0.00', load_parts[2] || '0.00' ],
					cpu: readCpuStat(),
					mem: readMemInfo(),
					disk: readDiskOverlay()
				},
				thermal: readThermalAndFan(),
				ports: readPhysicalPorts(board_name, fm_dev),
				wan,
				fm350: readFm350(wan.iface),
				services: {
					openbox: openbox_running,
					openbox_tun,
					openclash: openclash_running,
					fastpath,
					hw_offload,
					tcpcca
				},
				wifi: readWifiSummary(u),
				clients_count: length(clients),
				clients: slice(clients, 0, 8)
			};
		}
	}
};

return {
	'luci.zwrt_dash': methods,
	'luci.ap3000m_dash': methods
};
