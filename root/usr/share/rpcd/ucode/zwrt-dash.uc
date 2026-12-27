'use strict';

import { readfile, writefile, open, popen, access, lsdir, rename, unlink } from 'fs';
import { cursor } from 'uci';

const SYSROOT = getenv('ZWRT_DASH_SYSROOT') || '';

const FM350_CACHE_FILE = '/tmp/fm350.cache.status';
const FM350_BG_LOCK = '/tmp/fm350.bg.status.lock';
const FM350_FRESH_TTL = 25;
const FM350_STALE_MAX = 300;
const FM350_BG_LOCK_TTL = 15;

let _ubusMod = null;
let _ubusTried = false;
let _cachedArch = null;
let _cachedKernel = null;
let _diskCache = { ts: 0, val: null };
let _fanCache = { ts: 0, val: null };
let _procCache = { ts: 0, openbox: false, openclash: false };
let _iwInfoCache = { ts: 0, key: '', raw: '' };

const ALLOWED_ICONS = {
	auto: true,
	phone: true,
	laptop: true,
	desktop: true,
	tablet: true,
	tv: true,
	printer: true,
	iot: true,
	nas: true,
	router: true,
	game: true,
	camera: true
};

function sp(p) {
	return SYSROOT ? (SYSROOT + p) : p;
}

function trimStr(s) {
	return s ? trim(s) : '';
}

function isSafeIface(name) {
	return name && !!match(name, /^[a-zA-Z0-9._-]+$/);
}

function readNum(path) {
	let raw = readfile(sp(path));
	if (raw == null)
		return null;
	let t = trim(raw);
	if (!length(t) || !match(t, /^-?[0-9]+$/))
		return null;
	return int(t);
}

function parseIntSafe(v, def) {
	if (type(v) == 'int')
		return v;
	let s = trimStr('' + (v ?? ''));
	if (!length(s) || !match(s, /^-?[0-9]+$/))
		return def;
	return int(s);
}

function parseFloatSafe(v) {
	if (type(v) == 'int' || type(v) == 'double')
		return (v == v) ? (v + 0.0) : null;
	let s = trimStr('' + (v ?? ''));
	if (!length(s) || !match(s, /^-?[0-9]+(\.[0-9]+)?$/))
		return null;
	let n = +s;
	return (n == n) ? n : null;
}

function shellSq(s) {
	return "'" + replace('' + (s ?? ''), /'/g, "'\\''") + "'";
}

function runCmd(cmd) {
	let fd = popen(cmd, 'r');
	if (!fd)
		return '';
	let out = fd.read('all') || '';
	fd.close();
	return out;
}

/* Native in-process ubus IPC for external daemons (e.g. netifd).
 * NEVER call rpcd-hosted luci.* objects here to avoid single-threaded rpcd deadlock. */
function ubusCall(obj, method, params) {
	if (SYSROOT)
		return null;
	if (!_ubusTried) {
		_ubusTried = true;
		try {
			_ubusMod = require('ubus');
		} catch (e) {
			_ubusMod = null;
		}
	}
	if (_ubusMod) {
		try {
			let conn = _ubusMod.connect();
			if (conn) {
				let res = conn.call(obj, method, params || {});
				conn.disconnect();
				if (res != null)
					return res;
			}
		} catch (e) {}
	}
	let argStr = '';
	if (type(params) == 'object' && length(keys(params)) > 0)
		argStr = ' ' + shellSq(sprintf('%J', params));
	let raw = runCmd(`ubus call ${shellSq(obj)} ${shellSq(method)}${argStr} 2>/dev/null`);
	if (raw) {
		try {
			return json(raw);
		} catch (e) {}
	}
	return null;
}

/* Zero-fork /proc process presence scan (cached 5s) replacing pgrep forks. */
function scanServiceProcs(needOpenbox, needOpenclash) {
	if (SYSROOT || (!needOpenbox && !needOpenclash))
		return { openbox: false, openclash: false };
	let now = time();
	if ((now - _procCache.ts) <= 5)
		return { openbox: _procCache.openbox, openclash: _procCache.openclash };

	let foundOb = false;
	let foundOc = false;
	for (let entry in (lsdir('/proc') || [])) {
		if (!match(entry, /^[0-9]+$/))
			continue;
		if (needOpenclash && !foundOc) {
			let comm = trimStr(readfile(`/proc/${entry}/comm`));
			if (comm == 'clash')
				foundOc = true;
		}
		if (needOpenbox && !foundOb) {
			let cmd = readfile(`/proc/${entry}/cmdline`);
			if (cmd && index(cmd, 'openbox-panel') >= 0)
				foundOb = true;
		}
		if ((!needOpenbox || foundOb) && (!needOpenclash || foundOc))
			break;
	}
	_procCache = { ts: now, openbox: foundOb, openclash: foundOc };
	return { openbox: foundOb, openclash: foundOc };
}

function readCachedArch() {
	if (_cachedArch != null && !SYSROOT)
		return _cachedArch;
	let v = trimStr(runCmd('uname -m')) || '';
	if (!SYSROOT)
		_cachedArch = v;
	return v;
}

function readCachedKernel() {
	if (_cachedKernel != null && !SYSROOT)
		return _cachedKernel;
	let v = trimStr(readfile(sp('/proc/sys/kernel/osrelease'))) || '';
	if (!v)
		v = trimStr(runCmd('uname -r')) || '';
	if (!SYSROOT)
		_cachedKernel = v;
	return v;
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
	let free_kb = info.MemFree || 0;
	let buffers_kb = info.Buffers || 0;
	let cached_kb = (info.Cached || 0) + (info.SReclaimable || 0);
	let avail = info.MemAvailable != null ? info.MemAvailable : (free_kb + buffers_kb + cached_kb);
	let used = total > avail ? total - avail : 0;
	return {
		total_kb: total,
		avail_kb: avail,
		used_kb: used,
		free_kb,
		buffers_kb,
		cached_kb,
		used_pct: total > 0 ? int((used * 100) / total) : 0
	};
}

function readCpuStat() {
	let raw = readfile(sp('/proc/stat')) || '';
	let first = split(raw, '\n')[0] || '';
	let parts = split(replace(trim(first), /\s+/g, ' '), ' ');
	let cores = 0;
	for (let line in split(raw, '\n')) {
		if (match(line, /^cpu\d+\s/))
			cores++;
	}
	if (!cores) {
		let ci = readfile(sp('/proc/cpuinfo')) || '';
		for (let line in split(ci, '\n')) {
			if (match(line, /^processor\s*:/))
				cores++;
		}
	}
	if (parts[0] != 'cpu' || length(parts) < 5)
		return { total: 0, idle: 0, cores: cores || 1 };
	let total = 0;
	for (let i = 1; i < length(parts); i++)
		total += int(parts[i]);
	let idle = int(parts[4]) + (length(parts) > 5 ? int(parts[5]) : 0);
	return { total, idle, cores: cores || 1 };
}

function readDiskOverlay() {
	let now = time();
	if (!SYSROOT && _diskCache.val != null && (now - _diskCache.ts) <= 30)
		return _diskCache.val;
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
	let res = {
		mount,
		total_kb: total,
		used_kb: used,
		avail_kb: avail,
		used_pct: total > 0 ? int((used * 100) / total) : 0
	};
	if (!SYSROOT)
		_diskCache = { ts: now, val: res };
	return res;
}

function readThermalAndFan() {
	let cpu_c = null;
	let wifi_c = null;
	let phy_c = null;
	let nvme_c = null;

	let tzs = lsdir(sp('/sys/class/thermal')) || [];
	let fallback_tz_c = null;
	for (let tz in tzs) {
		if (!match(tz, /^thermal_zone[0-9]+$/))
			continue;
		let t = readNum(`/sys/class/thermal/${tz}/temp`);
		if (t == null || t <= 0)
			continue;
		let deg = t > 1000 ? (t / 1000.0) : (t * 1.0);
		let ztype = lc(trimStr(readfile(sp(`/sys/class/thermal/${tz}/type`))));
		if (index(ztype, 'cpu') >= 0 || index(ztype, 'x86_pkg') >= 0 || index(ztype, 'soc') >= 0) {
			if (cpu_c == null || deg > cpu_c)
				cpu_c = deg;
		} else if (fallback_tz_c == null) {
			fallback_tz_c = deg;
		}
	}

	let hwmons = lsdir(sp('/sys/class/hwmon')) || [];
	let fan_rpm = null;
	for (let hw in hwmons) {
		if (!match(hw, /^hwmon[0-9]+$/))
			continue;
		let base = `/sys/class/hwmon/${hw}`;
		let name = lc(trimStr(readfile(sp(`${base}/name`))));
		if (!name)
			continue;
		let hwEntries = lsdir(sp(base)) || [];
		for (let ent in hwEntries) {
			if (!match(ent, /^temp[0-9]+_input$/))
				continue;
			let t = readNum(`${base}/${ent}`);
			if (t == null || t <= 0)
				continue;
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
			} else if (index(name, 'cpu') >= 0 || index(name, 'coretemp') >= 0 || index(name, 'k10temp') >= 0 || index(name, 'soc') >= 0 || index(name, 'acpitz') >= 0) {
				if (cpu_c == null || deg > cpu_c)
					cpu_c = deg;
			}
		}
		if (fan_rpm == null) {
			let r = readNum(`${base}/fan1_input`);
			if (r != null && r >= 0)
				fan_rpm = r;
		}
	}
	if (cpu_c == null && fallback_tz_c != null)
		cpu_c = fallback_tz_c;

	function mapFanModeCn(m) {
		if (m == 'auto') return '智能';
		if (m == 'manual') return '手动';
		if (m == 'override') return '临时覆写';
		if (m == 'crit_guard') return '高温守护';
		if (m == 'selftest') return '自检';
		return '兜底';
	}

	let has_zwrt_fan = access(sp('/usr/bin/zwrt-fanctl'), 'x') != null;
	let has_legacy_fan = access(sp('/usr/bin/airpi-fanctl'), 'x') != null;
	let has_fan = has_zwrt_fan || has_legacy_fan;
	let pwm = null;
	let fan_mode = 'auto';
	let fan_mode_cn = '智能';
	let fan_daemon = false;

	// Prefer zero-fork read of /tmp/zwrt-fan/state.json written by zwrt-fand
	let fan_state_read = false;
	let fstate_raw = readfile(sp('/tmp/zwrt-fan/state.json'));
	if (fstate_raw) {
		let fst = null;
		try { fst = json(fstate_raw); } catch (e) {}
		if (type(fst) == 'object' && (fst.actual_duty != null || fst.target_duty != null || fst.mode_effective)) {
			let fts = parseIntSafe(fst.ts, 0);
			let age = time() - fts;
			if (fts > 0 && (SYSROOT || (age >= -300 && age <= 60))) {
				has_fan = true;
				fan_state_read = true;
				if (fst.actual_duty != null)
					pwm = parseIntSafe(fst.actual_duty, null);
				else if (fst.target_duty != null)
					pwm = parseIntSafe(fst.target_duty, null);
				if (fst.rpm != null && parseIntSafe(fst.rpm, -1) >= 0)
					fan_rpm = parseIntSafe(fst.rpm, null);
				fan_mode = fst.mode_effective || 'auto';
				fan_mode_cn = mapFanModeCn(fan_mode);
				fan_daemon = true;
			}
		}
	}

	if (!fan_state_read && !SYSROOT && has_zwrt_fan) {
		let now = time();
		let fdata = null;
		if (_fanCache.val != null && (now - _fanCache.ts) <= 5) {
			fdata = _fanCache.val;
		} else {
			let jraw = runCmd('/usr/bin/zwrt-fanctl status --json 2>/dev/null');
			try {
				fdata = json(jraw);
				if (fdata && fdata.fan)
					_fanCache = { ts: now, val: fdata };
			} catch (e) {}
		}
		if (fdata && fdata.fan) {
			if (fdata.fan.duty != null)
				pwm = int(fdata.fan.duty);
			if (fdata.fan.rpm != null && int(fdata.fan.rpm) >= 0)
				fan_rpm = int(fdata.fan.rpm);
			fan_mode = fdata.fan.mode_effective || (fdata.config && fdata.config.mode) || 'auto';
			fan_mode_cn = mapFanModeCn(fan_mode);
			fan_daemon = !!fdata.daemon_running;
		}
	} else if (!fan_state_read && !SYSROOT && has_legacy_fan) {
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
		fan_rpm,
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

function readLanIp(u) {
	if (!SYSROOT) {
		let st = ubusCall('network.interface.lan', 'status', {});
		if (st && st['ipv4-address'] && length(st['ipv4-address']) > 0)
			return st['ipv4-address'][0].address || '';
	}
	try {
		let ip = u.get('network', 'lan', 'ipaddr');
		if (ip)
			return ip;
	} catch (e) {}
	return '';
}

function readWanSummary(boardName, fmDev) {
	let iface = '';
	let up = false;
	let proto = '';
	let ipv4 = '';
	let gateway = '';
	let dns = [];

	if (!SYSROOT) {
		let st = ubusCall('network.interface.wan', 'status', {});
		if (st) {
			up = !!st.up;
			proto = st.proto || '';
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
			if (st['dns-server'] && length(st['dns-server']) > 0)
				dns = slice(st['dns-server'], 0, 2);
		}
	}
	if (!iface) {
		let defIf = detectDefaultRouteIface();
		if (defIf && defIf != fmDev)
			iface = defIf;
		else if (boardName == 'airpi,ap3000m')
			iface = 'eth1';
		else if (access(sp('/sys/class/net/wan')) != null)
			iface = 'wan';
		else
			iface = defIf || 'eth0';
	}
	if (!up && isSafeIface(iface)) {
		let c = readNum(`/sys/class/net/${iface}/carrier`);
		let oper = trimStr(readfile(sp(`/sys/class/net/${iface}/operstate`)));
		if (c == 1 || oper == 'up')
			up = true;
	}
	return {
		iface,
		up,
		proto,
		ipv4,
		gateway,
		dns,
		rx_bytes: isSafeIface(iface) ? (readNum(`/sys/class/net/${iface}/statistics/rx_bytes`) || 0) : 0,
		tx_bytes: isSafeIface(iface) ? (readNum(`/sys/class/net/${iface}/statistics/tx_bytes`) || 0) : 0,
		rx_errors: isSafeIface(iface) ? (readNum(`/sys/class/net/${iface}/statistics/rx_errors`) || 0) : 0,
		tx_errors: isSafeIface(iface) ? (readNum(`/sys/class/net/${iface}/statistics/tx_errors`) || 0) : 0
	};
}

function readWan6Summary() {
	let st = null;
	if (SYSROOT) {
		let raw = readfile(sp('/tmp/zwrt-dash-mock/wan6_status.json'));
		if (raw) {
			try { st = json(raw); } catch (e) {}
		}
	} else {
		st = ubusCall('network.interface.wan6', 'status', {});
	}
	if (!st || type(st) != 'object') {
		return { up: false, proto: '', ip6: '', prefix: '', dns6: [] };
	}
	let ip6 = '';
	if (type(st['ipv6-address']) == 'array' && length(st['ipv6-address']) > 0) {
		let a0 = st['ipv6-address'][0];
		if (a0 && a0.address)
			ip6 = a0.mask != null ? (a0.address + '/' + a0.mask) : a0.address;
	}
	let prefix = '';
	if (type(st['ipv6-prefix']) == 'array' && length(st['ipv6-prefix']) > 0) {
		let p0 = st['ipv6-prefix'][0];
		if (p0 && p0.address)
			prefix = p0.mask != null ? (p0.address + '/' + p0.mask) : p0.address;
	}
	let dns6 = [];
	if (type(st['dns-server']) == 'array' && length(st['dns-server']) > 0)
		dns6 = slice(st['dns-server'], 0, 2);
	return {
		up: !!st.up,
		proto: st.proto || '',
		ip6,
		prefix,
		dns6
	};
}

/* Read shared /tmp/fm350.cache.status written by luci-app-zwrt-fm350 (<1ms, zero fork). */
function readFm350CacheEntry() {
	let txt = readfile(sp(FM350_CACHE_FILE));
	if (!txt)
		return null;
	let nl = index(txt, '\n');
	if (nl < 0)
		return null;
	let tsMatch = match(substr(txt, 0, nl), /^[0-9]+/);
	if (!tsMatch)
		return null;
	let age = time() - int(tsMatch[0]);
	if (age < 0)
		age = 0;
	let raw = substr(txt, nl + 1);
	if (!length(raw) || substr(raw, 0, 1) != '{')
		return null;
	return { age, raw };
}

function writeFm350CacheAtomic(raw) {
	if (SYSROOT || !raw || substr(raw, 0, 1) != '{')
		return;
	let tmp = FM350_CACHE_FILE + '.dash.' + time();
	let body = '' + time() + '\n' + raw;
	if (writefile(tmp, body)) {
		if (!rename(tmp, FM350_CACHE_FILE)) {
			writefile(FM350_CACHE_FILE, body);
			try { unlink(tmp); } catch (e) {}
		}
	}
}

/* Non-blocking background refresh of /tmp/fm350.cache.status (never blocks rpcd). */
function bgRefreshFm350Cache() {
	if (SYSROOT)
		return;
	let lockTxt = readfile(FM350_BG_LOCK);
	if (lockTxt) {
		let lm = match(lockTxt, /^[0-9]+/);
		if (lm && (time() - int(lm[0])) < FM350_BG_LOCK_TTL)
			return;
	}
	if (!writefile(FM350_BG_LOCK, '' + time()))
		return;
	let outTmp = '/tmp/fm350.dash.bg.out';
	let cacheTmp = FM350_CACHE_FILE + '.dashbg';
	let shCmd = `(timeout 6 fm350d status 2>/dev/null > '${outTmp}'; `
		+ `if [ -s '${outTmp}' ] && grep -q '^{' '${outTmp}' 2>/dev/null; then `
		+ `{ date +%s; cat '${outTmp}'; } > '${cacheTmp}' && mv -f '${cacheTmp}' '${FM350_CACHE_FILE}'; `
		+ `fi; rm -f '${outTmp}' '${cacheTmp}' '${FM350_BG_LOCK}') </dev/null >/dev/null 2>&1 &`;
	try {
		let fd = popen(shCmd, 'r');
		if (fd)
			fd.close();
	} catch (e) {
		try { unlink(FM350_BG_LOCK); } catch (e2) {}
	}
}

function readFm350(dev) {
	let safeDev = isSafeIface(dev) ? dev : 'eth2';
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
		rx_bytes: readNum(`/sys/class/net/${safeDev}/statistics/rx_bytes`) || 0,
		tx_bytes: readNum(`/sys/class/net/${safeDev}/statistics/tx_bytes`) || 0,
		rx_errors: readNum(`/sys/class/net/${safeDev}/statistics/rx_errors`) || 0,
		tx_errors: readNum(`/sys/class/net/${safeDev}/statistics/tx_errors`) || 0,
		iface: safeDev
	};

	if (access(sp('/usr/sbin/fm350d'), 'x') == null && access(sp('/usr/bin/fm350d'), 'x') == null)
		return res;

	let raw = '';
	let cached = readFm350CacheEntry();
	if (cached && cached.age <= FM350_STALE_MAX) {
		raw = cached.raw;
		if (!SYSROOT && cached.age > FM350_FRESH_TTL)
			bgRefreshFm350Cache();
	} else if (SYSROOT) {
		raw = readfile(sp('/tmp/zwrt-dash-mock/fm350.json')) || '';
	} else {
		raw = runCmd('timeout 3 fm350d status 2>/dev/null');
		if (raw)
			writeFm350CacheAtomic(raw);
	}
	if (raw) {
		try {
			let parsed = json(raw);
			let st = parsed && (parsed.status || parsed);
			if (st && (st.signal || st.pdp)) {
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

function readPortState(dev, label, role) {
	if (!isSafeIface(dev) || access(sp(`/sys/class/net/${dev}`)) == null)
		return null;
	let carrier = readNum(`/sys/class/net/${dev}/carrier`);
	let speed = readNum(`/sys/class/net/${dev}/speed`);
	let oper = trimStr(readfile(sp(`/sys/class/net/${dev}/operstate`)));
	let duplex = trimStr(readfile(sp(`/sys/class/net/${dev}/duplex`)));
	return {
		dev,
		label,
		role: role || 'lan',
		up: carrier == 1 || oper == 'up',
		speed: (speed != null && speed > 0) ? speed : 0,
		duplex: duplex || '',
		rx_bytes: readNum(`/sys/class/net/${dev}/statistics/rx_bytes`) || 0,
		tx_bytes: readNum(`/sys/class/net/${dev}/statistics/tx_bytes`) || 0,
		rx_errors: readNum(`/sys/class/net/${dev}/statistics/rx_errors`) || 0,
		tx_errors: readNum(`/sys/class/net/${dev}/statistics/tx_errors`) || 0,
		rx_dropped: readNum(`/sys/class/net/${dev}/statistics/rx_dropped`) || 0,
		tx_dropped: readNum(`/sys/class/net/${dev}/statistics/tx_dropped`) || 0
	};
}

function readPhysicalPorts(boardName, modemDev, wanIface) {
	let list = [];
	if (boardName == 'airpi,ap3000m') {
		for (let spec in [ ['eth0', '2.5G LAN', 'lan'], ['eth1', '1G WAN', 'wan'] ]) {
			let p = readPortState(spec[0], spec[1], spec[2]);
			if (p)
				push(list, p);
		}
		return list;
	}

	let seen = {};
	let dsaSpecs = [
		['wan', 'WAN', 'wan'], ['lan1', 'LAN1', 'lan'], ['lan2', 'LAN2', 'lan'], ['lan3', 'LAN3', 'lan'],
		['lan4', 'LAN4', 'lan'], ['lan5', 'LAN5', 'lan'], ['lan6', 'LAN6', 'lan']
	];
	for (let spec in dsaSpecs) {
		if (spec[0] == modemDev)
			continue;
		let p = readPortState(spec[0], spec[1], spec[2]);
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
			let role = (dev == wanIface || dev == 'wan') ? 'wan' : 'lan';
			let p = readPortState(dev, uc(dev), role);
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

function parseRateLine(val) {
	let rate = null;
	let width = 20;
	let mcs = '';
	let gen = 'Legacy';
	let rm = match(val, /([0-9]+(\.[0-9]+)?)\s*MBit\/s/i);
	if (rm)
		rate = +rm[1];
	let wm = match(val, /(\d+)\s*MHz/i);
	if (wm)
		width = int(wm[1]);
	if (index(val, 'EHT-MCS') >= 0) {
		gen = 'Wi-Fi 7';
		let mm = match(val, /(EHT-MCS\s+\d+)/);
		mcs = mm ? mm[1] : 'EHT';
	} else if (index(val, 'HE-MCS') >= 0) {
		gen = 'Wi-Fi 6';
		let mm = match(val, /(HE-MCS\s+\d+)/);
		mcs = mm ? mm[1] : 'HE';
	} else if (index(val, 'VHT-MCS') >= 0) {
		gen = 'Wi-Fi 5';
		let mm = match(val, /(VHT-MCS\s+\d+)/);
		mcs = mm ? mm[1] : 'VHT';
	} else if (match(val, /(^|[^A-Za-z0-9-])MCS\s+\d+/)) {
		gen = 'Wi-Fi 4';
		let mm = match(val, /(MCS\s+\d+)/);
		mcs = mm ? mm[1] : 'HT';
	}
	return { rate, width, mcs, gen };
}

function genRank(g) {
	if (g == 'Wi-Fi 7') return 7;
	if (g == 'Wi-Fi 6') return 6;
	if (g == 'Wi-Fi 5') return 5;
	if (g == 'Wi-Fi 4') return 4;
	return 1;
}

function parseStationDump(raw) {
	let stations = [];
	let cur = null;
	for (let line in split(raw || '', '\n')) {
		let hm = match(line, /^Station\s+([0-9a-fA-F:]{17})\s+\(on\s+([^\)]+)\)/);
		if (hm) {
			if (cur)
				push(stations, cur);
			cur = {
				mac: lc(hm[1]),
				ifname: trimStr(hm[2]),
				signal_dbm: null,
				signal_avg_dbm: null,
				rx_rate_mbps: null,
				tx_rate_mbps: null,
				rx_width_mhz: 20,
				tx_width_mhz: 20,
				rx_mcs: '',
				tx_mcs: '',
				generation: 'Legacy',
				rx_bytes: 0,
				tx_bytes: 0,
				tx_packets: 0,
				tx_retries: 0,
				tx_failed: 0,
				connected_sec: 0,
				inactive_ms: 0,
				wmm: false
			};
			continue;
		}
		if (!cur)
			continue;
		let kv = match(line, /^\s+([^:]+):\s*(.*)$/);
		if (!kv)
			continue;
		let k = lc(trimStr(kv[1]));
		let v = trimStr(kv[2]);
		if (k == 'signal') {
			let sm = match(v, /^(-?\d+)/);
			if (sm)
				cur.signal_dbm = int(sm[1]);
		} else if (k == 'signal avg') {
			let sm = match(v, /^(-?\d+)/);
			if (sm)
				cur.signal_avg_dbm = int(sm[1]);
		} else if (k == 'tx bitrate') {
			let pr = parseRateLine(v);
			cur.tx_rate_mbps = pr.rate;
			cur.tx_width_mhz = pr.width;
			cur.tx_mcs = pr.mcs;
			if (genRank(pr.gen) > genRank(cur.generation))
				cur.generation = pr.gen;
		} else if (k == 'rx bitrate') {
			let pr = parseRateLine(v);
			cur.rx_rate_mbps = pr.rate;
			cur.rx_width_mhz = pr.width;
			cur.rx_mcs = pr.mcs;
			if (genRank(pr.gen) > genRank(cur.generation))
				cur.generation = pr.gen;
		} else if (k == 'rx bytes') {
			cur.rx_bytes = int(v) || 0;
		} else if (k == 'tx bytes') {
			cur.tx_bytes = int(v) || 0;
		} else if (k == 'tx packets') {
			cur.tx_packets = int(v) || 0;
		} else if (k == 'tx retries') {
			cur.tx_retries = int(v) || 0;
		} else if (k == 'tx failed') {
			cur.tx_failed = int(v) || 0;
		} else if (k == 'connected time') {
			let cm = match(v, /(\d+)/);
			if (cm)
				cur.connected_sec = int(cm[1]);
		} else if (k == 'inactive time') {
			let im = match(v, /(\d+)/);
			if (im)
				cur.inactive_ms = int(im[1]);
		} else if (k == 'wmm/wme') {
			cur.wmm = (lc(v) == 'yes');
		}
	}
	if (cur)
		push(stations, cur);
	return stations;
}

function parseIwInfoBlock(raw) {
	let map = {};
	let cur = null;
	for (let line in split(raw || '', '\n')) {
		let im = match(line, /^Interface\s+([a-zA-Z0-9._-]+)/);
		if (im) {
			cur = { ifname: im[1], channel: null, freq_mhz: null, width_mhz: null, txpower_dbm: null, noise_dbm: null, ssid: '' };
			map[cur.ifname] = cur;
			continue;
		}
		if (!cur)
			continue;
		let cm = match(line, /channel\s+(\d+)\s+\((\d+)\s*MHz\)(,\s*width:\s*(\d+)\s*MHz)?/i);
		if (cm) {
			cur.channel = int(cm[1]);
			cur.freq_mhz = int(cm[2]);
			if (cm[4])
				cur.width_mhz = int(cm[4]);
			continue;
		}
		let tm = match(line, /txpower\s+([0-9]+(\.[0-9]+)?)\s*dBm/i);
		if (tm) {
			cur.txpower_dbm = int(+tm[1] + 0.5);
			continue;
		}
		let nm = match(line, /noise:\s*(-?\d+)\s*dBm/i);
		if (nm) {
			cur.noise_dbm = int(nm[1]);
			continue;
		}
		let sm = match(line, /^\s+ssid\s+(.+)$/);
		if (sm)
			cur.ssid = trimStr(sm[1]);
	}
	return map;
}

function bandLabel(bandKey, freqMhz) {
	let bk = lc(bandKey || '');
	if (bk == '6g' || (freqMhz && freqMhz >= 5925)) return '6 GHz';
	if (bk == '5g' || (freqMhz && freqMhz >= 4900)) return '5 GHz';
	if (bk == '2g' || (freqMhz && freqMhz >= 2400 && freqMhz <= 2500)) return '2.4 GHz';
	return bandKey || 'Wi-Fi';
}

function htmodeToGen(htmode, bandKey) {
	let h = uc(htmode || '');
	if (index(h, 'EHT') == 0) return 'Wi-Fi 7';
	if (index(h, 'HE') == 0) return 'Wi-Fi 6';
	if (index(h, 'VHT') == 0) return 'Wi-Fi 5';
	if (index(h, 'HT') == 0) return 'Wi-Fi 4';
	return bandKey == '6g' ? 'Wi-Fi 6E' : 'Wi-Fi';
}

function htmodeToWidth(htmode) {
	let m = match(uc(htmode || ''), /(\d+)/);
	return m ? int(m[1]) : 20;
}

function channelToFreq(ch, bandKey) {
	if (!ch || ch <= 0)
		return null;
	if (bandKey == '2g')
		return ch == 14 ? 2484 : (2407 + ch * 5);
	if (bandKey == '6g')
		return 5950 + ch * 5;
	if (ch >= 32)
		return 5000 + ch * 5;
	return null;
}

function readWifiAndStations(u) {
	let radioMap = {};
	let radioOrder = [];
	let ifaceToMeta = {};

	try {
		u.foreach('wireless', 'wifi-device', (s) => {
			let dev = s['.name'];
			if (!dev)
				return;
			let bk = lc(s.band || '');
			if (!bk) {
				let ch = int(s.channel || 0);
				bk = ch > 14 ? '5g' : '2g';
			}
			radioMap[dev] = {
				device: dev,
				band_key: bk,
				band: bandLabel(bk, null),
				up: s.disabled != '1',
				disabled: s.disabled == '1',
				channel: int(s.channel || 0) || null,
				freq_mhz: channelToFreq(int(s.channel || 0), bk),
				width_mhz: htmodeToWidth(s.htmode),
				htmode: s.htmode || '',
				generation: htmodeToGen(s.htmode, bk),
				txpower_dbm: s.txpower ? int(s.txpower) : null,
				noise_dbm: null,
				rx_bytes: 0,
				tx_bytes: 0,
				ifaces: []
			};
			push(radioOrder, dev);
		});
	} catch (e) {}

	let wsParsed = null;
	if (SYSROOT) {
		let wsRaw = readfile(sp('/tmp/zwrt-dash-mock/wireless_status.json')) || '';
		if (wsRaw) {
			try { wsParsed = json(wsRaw); } catch (e) {}
		}
	} else {
		wsParsed = ubusCall('network.wireless', 'status', {});
	}

	if (wsParsed) {
		for (let dev in keys(wsParsed)) {
			let rd = wsParsed[dev];
			if (!rd)
				continue;
			let cfg = rd.config || {};
			let bk = lc(cfg.band || (radioMap[dev] && radioMap[dev].band_key) || '');
			if (!radioMap[dev]) {
				radioMap[dev] = {
					device: dev,
					band_key: bk || '2g',
					band: bandLabel(bk || '2g', null),
					up: !!rd.up,
					disabled: !!rd.disabled,
					channel: int(cfg.channel || 0) || null,
					freq_mhz: channelToFreq(int(cfg.channel || 0), bk),
					width_mhz: htmodeToWidth(cfg.htmode),
					htmode: cfg.htmode || '',
					generation: htmodeToGen(cfg.htmode, bk),
					txpower_dbm: cfg.txpower ? int(cfg.txpower) : null,
					noise_dbm: null,
					rx_bytes: 0,
					tx_bytes: 0,
					ifaces: []
				};
				push(radioOrder, dev);
			} else {
				radioMap[dev].up = !!rd.up;
				radioMap[dev].disabled = !!rd.disabled;
				if (cfg.htmode) {
					radioMap[dev].htmode = cfg.htmode;
					radioMap[dev].width_mhz = htmodeToWidth(cfg.htmode);
					radioMap[dev].generation = htmodeToGen(cfg.htmode, radioMap[dev].band_key);
				}
				if (cfg.channel && int(cfg.channel) > 0)
					radioMap[dev].channel = int(cfg.channel);
			}

			for (let vif in (rd.interfaces || [])) {
				let vcfg = vif.config || {};
				let ifname = vif.ifname || '';
				let item = {
					ifname,
					ssid: vcfg.ssid || '',
					encryption: vcfg.encryption || 'none',
					network: (vcfg.network && length(vcfg.network) > 0) ? vcfg.network[0] : 'lan',
					up: !!rd.up && !vcfg.disabled,
					rx_bytes: isSafeIface(ifname) ? (readNum(`/sys/class/net/${ifname}/statistics/rx_bytes`) || 0) : 0,
					tx_bytes: isSafeIface(ifname) ? (readNum(`/sys/class/net/${ifname}/statistics/tx_bytes`) || 0) : 0,
					clients_count: 0
				};
				push(radioMap[dev].ifaces, item);
				radioMap[dev].rx_bytes += item.rx_bytes;
				radioMap[dev].tx_bytes += item.tx_bytes;
				if (ifname)
					ifaceToMeta[ifname] = { radio: radioMap[dev], iface: item };
			}
		}
	}

	// Fallback / supplement from UCI wifi-iface when ubus wireless status was empty (e.g. sysroot)
	let hasAnyIface = false;
	for (let dev in radioOrder) {
		if (length(radioMap[dev].ifaces) > 0) {
			hasAnyIface = true;
			break;
		}
	}
	if (!hasAnyIface) {
		try {
			let idx = 0;
			u.foreach('wireless', 'wifi-iface', (s) => {
				if (s.disabled == '1')
					return;
				let dev = s.device || ('radio' + idx);
				let bk = lc(u.get('wireless', dev, 'band') || '');
				if (!radioMap[dev]) {
					radioMap[dev] = {
						device: dev,
						band_key: bk || '2g',
						band: bandLabel(bk || '2g', null),
						up: true,
						disabled: false,
						channel: null,
						freq_mhz: null,
						width_mhz: 20,
						htmode: '',
						generation: 'Wi-Fi',
						txpower_dbm: null,
						noise_dbm: null,
						rx_bytes: 0,
						tx_bytes: 0,
						ifaces: []
					};
					push(radioOrder, dev);
				}
				let ifname = s.ifname || '';
				let item = {
					ifname,
					ssid: s.ssid || '',
					encryption: s.encryption || 'none',
					network: s.network || 'lan',
					up: true,
					rx_bytes: isSafeIface(ifname) ? (readNum(`/sys/class/net/${ifname}/statistics/rx_bytes`) || 0) : 0,
					tx_bytes: isSafeIface(ifname) ? (readNum(`/sys/class/net/${ifname}/statistics/tx_bytes`) || 0) : 0,
					clients_count: 0
				};
				push(radioMap[dev].ifaces, item);
				if (ifname)
					ifaceToMeta[ifname] = { radio: radioMap[dev], iface: item };
				idx++;
			});
		} catch (e) {}
	}

	// Collect iw info (15s cached) + station dump + bridge fdb + ip -6 neigh in ONE batched shell command
	let iwInfoRaw = '';
	let staRaw = '';
	let fdbRaw = null;
	let ip6NeighRaw = '';
	if (SYSROOT) {
		iwInfoRaw = readfile(sp('/tmp/zwrt-dash-mock/iw_info.txt')) || '';
		staRaw = readfile(sp('/tmp/zwrt-dash-mock/iw_stations.txt')) || '';
		ip6NeighRaw = readfile(sp('/tmp/zwrt-dash-mock/ip6_neigh.txt')) || '';
	} else {
		let ifnames = [];
		for (let ifn in keys(ifaceToMeta)) {
			if (isSafeIface(ifn))
				push(ifnames, ifn);
		}
		if (!length(ifnames)) {
			for (let d in (lsdir('/sys/class/net') || [])) {
				if (match(d, /^(phy[0-9]+-ap[0-9]+|wlan[0-9]+|ra[x0-9]+|apcli[0-9]+)$/) && isSafeIface(d))
					push(ifnames, d);
			}
		}
		let listStr = join(' ', ifnames);
		let now = time();
		let needIwInfo = (length(ifnames) > 0) && (_iwInfoCache.key != listStr || (now - _iwInfoCache.ts) > 15);
		let cmdParts = [];
		if (needIwInfo) {
			push(cmdParts, `printf '===ZW_IW_INFO===\\n'; for i in ${listStr}; do iw dev "$i" info 2>/dev/null; n=$(iwinfo "$i" info 2>/dev/null | sed -n 's/.*Noise:[[:space:]]*\\(-\\{0,1\\}[0-9][0-9]*\\).*/\\1/p' | head -n1); [ -n "$n" ] && echo "	noise: $n dBm"; done`);
		}
		if (length(ifnames) > 0) {
			push(cmdParts, `printf '===ZW_IW_STA===\\n'; for i in ${listStr}; do iw dev "$i" station dump 2>/dev/null; done`);
		}
		push(cmdParts, `printf '===ZW_FDB===\\n'; bridge fdb show 2>/dev/null`);
		push(cmdParts, `printf '===ZW_IP6===\\n'; ip -6 neigh show 2>/dev/null`);
		let batch = runCmd(join('; ', cmdParts));
		let curSec = '';
		let infoLines = [];
		let staLines = [];
		let fdbLines = [];
		let ip6Lines = [];
		for (let line in split(batch, '\n')) {
			if (line == '===ZW_IW_INFO===') { curSec = 'info'; continue; }
			if (line == '===ZW_IW_STA===') { curSec = 'sta'; continue; }
			if (line == '===ZW_FDB===') { curSec = 'fdb'; continue; }
			if (line == '===ZW_IP6===') { curSec = 'ip6'; continue; }
			if (curSec == 'info') push(infoLines, line);
			else if (curSec == 'sta') push(staLines, line);
			else if (curSec == 'fdb') push(fdbLines, line);
			else if (curSec == 'ip6') push(ip6Lines, line);
		}
		if (needIwInfo) {
			iwInfoRaw = join('\n', infoLines);
			_iwInfoCache = { ts: now, key: listStr, raw: iwInfoRaw };
		} else if (length(ifnames) > 0) {
			iwInfoRaw = _iwInfoCache.raw;
		}
		staRaw = join('\n', staLines);
		fdbRaw = join('\n', fdbLines);
		ip6NeighRaw = join('\n', ip6Lines);
	}

	let iwMap = parseIwInfoBlock(iwInfoRaw);
	for (let ifn in keys(iwMap)) {
		let info = iwMap[ifn];
		let meta = ifaceToMeta[ifn];
		if (meta && meta.radio) {
			let r = meta.radio;
			if (info.channel) r.channel = info.channel;
			if (info.freq_mhz) {
				r.freq_mhz = info.freq_mhz;
				r.band = bandLabel(r.band_key, info.freq_mhz);
			}
			if (info.width_mhz) r.width_mhz = info.width_mhz;
			if (info.txpower_dbm != null) r.txpower_dbm = info.txpower_dbm;
			if (info.noise_dbm != null) r.noise_dbm = info.noise_dbm;
			if (info.ssid && !meta.iface.ssid) meta.iface.ssid = info.ssid;
		}
	}

	let stations = parseStationDump(staRaw);
	for (let st in stations) {
		let meta = ifaceToMeta[st.ifname];
		if (meta) {
			st.radio = meta.radio.device;
			st.band = meta.radio.band;
			st.band_key = meta.radio.band_key;
			st.ssid = meta.iface.ssid || '';
			st.noise_dbm = meta.radio.noise_dbm;
			meta.iface.clients_count++;
		} else {
			st.radio = '';
			st.band = 'Wi-Fi';
			st.band_key = '';
			st.ssid = st.ifname;
			st.noise_dbm = null;
		}
	}

	let radios = [];
	for (let dev in radioOrder) {
		let r = radioMap[dev];
		if (!r.freq_mhz && r.channel)
			r.freq_mhz = channelToFreq(r.channel, r.band_key);
		push(radios, r);
	}

	return {
		radios,
		stations_list: stations,
		stations: length(stations),
		fdb_raw: fdbRaw,
		ip6_neigh_raw: ip6NeighRaw
	};
}

function isMulticastMac(mac) {
	let first = substr(mac || '', 0, 2);
	if (!match(first, /^[0-9a-fA-F]{2}$/))
		return false;
	let v = hex(first);
	return v != null && ((v & 1) == 1);
}

function parseIp6Neighbors(raw) {
	let macToIps = {};
	let seen = {};
	if (!raw)
		return macToIps;
	for (let line in split(raw, '\n')) {
		let t = trimStr(line);
		if (!t)
			continue;
		let u = uc(t);
		if (index(u, 'FAILED') >= 0 || index(u, 'INCOMPLETE') >= 0)
			continue;
		let parts = split(replace(t, /\s+/g, ' '), ' ');
		if (length(parts) < 5)
			continue;
		let ip6 = lc(parts[0]);
		if (index(ip6, ':') < 0)
			continue;
		let mac = '';
		for (let i = 1; i < length(parts) - 1; i++) {
			if (parts[i] == 'lladdr') {
				mac = lc(parts[i + 1]);
				break;
			}
		}
		if (!mac || !match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/) || isMulticastMac(mac))
			continue;
		let dk = mac + '|' + ip6;
		if (seen[dk])
			continue;
		seen[dk] = true;
		if (!macToIps[mac])
			macToIps[mac] = [];
		// Prioritize global / ULA addresses ahead of fe80:: link-local
		if (index(ip6, 'fe80:') == 0)
			push(macToIps[mac], ip6);
		else
			unshift(macToIps[mac], ip6);
	}
	return macToIps;
}

function readBridgeFdb(ports, prefetchedRaw) {
	let portSet = {};
	let portMap = {};
	for (let p in ports) {
		if (p.role != 'wan') {
			portSet[p.dev] = true;
			portMap[p.dev] = p;
		}
	}

	let raw = '';
	if (SYSROOT) {
		raw = readfile(sp('/tmp/zwrt-dash-mock/bridge_fdb.txt')) || '';
	} else if (prefetchedRaw != null) {
		raw = prefetchedRaw;
	} else {
		raw = runCmd('bridge fdb show 2>/dev/null');
	}

	let macToPort = {};
	let portCounts = {};

	for (let line in split(raw, '\n')) {
		let t = trim(line);
		if (!t)
			continue;
		if (index(t, 'permanent') >= 0 || index(t, 'self') >= 0 || index(t, 'local') >= 0)
			continue;
		let m = match(t, /^([0-9a-fA-F:]{17})\s+dev\s+([a-zA-Z0-9._-]+)/);
		if (!m)
			continue;
		let mac = lc(m[1]);
		let dev = m[2];
		if (!portSet[dev] || isMulticastMac(mac))
			continue;
		if (!macToPort[mac]) {
			macToPort[mac] = dev;
			portCounts[dev] = (portCounts[dev] || 0) + 1;
		}
	}

	// Fallback to brctl showmacs on minimal routers without iproute2 bridge
	if (!length(keys(macToPort)) && !SYSROOT && access('/sys/class/net/br-lan/brif') != null) {
		let portNoMap = {};
		for (let pdev in (lsdir('/sys/class/net/br-lan/brif') || [])) {
			if (!portSet[pdev])
				continue;
			let pnoRaw = trimStr(readfile(`/sys/class/net/br-lan/brif/${pdev}/port_no`));
			if (pnoRaw) {
				let pno = match(pnoRaw, /^0x/i) ? hex(pnoRaw) : int(pnoRaw);
				if (pno > 0)
					portNoMap[pno] = pdev;
			}
		}
		if (length(keys(portNoMap)) > 0) {
			let brOut = runCmd('brctl showmacs br-lan 2>/dev/null');
			for (let line in split(brOut, '\n')) {
				let cols = split(replace(trim(line), /\s+/g, ' '), ' ');
				if (length(cols) < 4 || cols[2] == 'yes')
					continue;
				let pno = int(cols[0]);
				let mac = lc(cols[1]);
				let dev = portNoMap[pno];
				if (dev && match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/) && !isMulticastMac(mac) && !macToPort[mac]) {
					macToPort[mac] = dev;
					portCounts[dev] = (portCounts[dev] || 0) + 1;
				}
			}
		}
	}

	return { macToPort, portCounts, portMap };
}

function readDhcpAndArp() {
	let dhcp = {};
	let arp = {};

	let raw = readfile(sp('/tmp/dhcp.leases')) || '';
	for (let line in split(raw, '\n')) {
		let t = trim(line);
		if (!t)
			continue;
		let p = split(replace(t, /\s+/g, ' '), ' ');
		if (length(p) >= 4) {
			let mac = lc(p[1]);
			dhcp[mac] = {
				mac,
				ip: p[2],
				name: (p[3] && p[3] != '*') ? p[3] : '',
				lease_exp: int(p[0] || 0)
			};
		}
	}

	let arpRaw = readfile(sp('/proc/net/arp')) || '';
	let first = true;
	for (let line in split(arpRaw, '\n')) {
		if (first) {
			first = false;
			continue;
		}
		let t = trim(line);
		if (!t)
			continue;
		let p = split(replace(t, /\s+/g, ' '), ' ');
		if (length(p) >= 6) {
			let ip = p[0];
			let flags = p[2];
			let mac = lc(p[3]);
			if (mac && mac != '00:00:00:00:00:00' && flags != '0x0') {
				arp[mac] = { ip, dev: p[5] };
			}
		}
	}

	return { dhcp, arp };
}

function readDashConfig(u) {
	let aliases = {};
	let prefs = {
		unit: 'bits',
		compact_topo: false,
		low_power: false,
		chart_style: 'area'
	};
	try {
		u.foreach('zwrt_dash', 'alias', (s) => {
			if (!s.mac)
				return;
			let mac = lc(trimStr(s.mac));
			if (!match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/))
				return;
			aliases[mac] = {
				name: trimStr(s.name || ''),
				icon: ALLOWED_ICONS[s.icon] ? s.icon : 'auto',
				ignore_signal_warn: s.ignore_signal_warn == '1'
			};
		});
		let unit = u.get('zwrt_dash', 'ui', 'unit');
		if (unit == 'bytes' || unit == 'bits')
			prefs.unit = unit;
		prefs.compact_topo = u.get('zwrt_dash', 'ui', 'compact_topo') == '1';
		prefs.low_power = u.get('zwrt_dash', 'ui', 'low_power') == '1';
		let cs = u.get('zwrt_dash', 'ui', 'chart_style');
		if (cs == 'bar' || cs == 'area')
			prefs.chart_style = cs;
	} catch (e) {}
	return { aliases, prefs };
}

function buildUnifiedClients(wifiData, fdbData, netData, aliases, ip6ByMac, excludeDevs, lanDevs) {
	let byMac = {};
	let list = [];
	let v6Map = ip6ByMac || {};

	// 1. Active Wi-Fi stations
	for (let st in (wifiData.stations_list || [])) {
		let mac = st.mac;
		let d = netData.dhcp[mac];
		let a = netData.arp[mac];
		let al = aliases[mac];
		let entry = {
			mac,
			ip: (d && d.ip) || (a && a.ip) || '',
			dhcp_name: (d && d.name) || '',
			alias: (al && al.name) || '',
			icon: (al && al.icon) || 'auto',
			ignore_signal_warn: !!(al && al.ignore_signal_warn),
			type: 'wifi',
			online: true,
			radio: st.radio || '',
			band: st.band || 'Wi-Fi',
			band_key: st.band_key || '',
			ssid: st.ssid || '',
			ifname: st.ifname || '',
			port: '',
			port_label: '',
			port_speed: 0,
			shared_port: false,
			signal_dbm: st.signal_dbm,
			signal_avg_dbm: st.signal_avg_dbm,
			noise_dbm: st.noise_dbm,
			rx_rate_mbps: st.rx_rate_mbps,
			tx_rate_mbps: st.tx_rate_mbps,
			rx_width_mhz: st.rx_width_mhz,
			tx_width_mhz: st.tx_width_mhz,
			rx_mcs: st.rx_mcs,
			tx_mcs: st.tx_mcs,
			generation: st.generation || 'Legacy',
			rx_bytes: st.rx_bytes || 0,
			tx_bytes: st.tx_bytes || 0,
			tx_packets: st.tx_packets || 0,
			tx_retries: st.tx_retries || 0,
			tx_failed: st.tx_failed || 0,
			connected_sec: st.connected_sec || 0,
			inactive_ms: st.inactive_ms || 0,
			wmm: !!st.wmm
		};
		byMac[mac] = entry;
		push(list, entry);
	}

	// 2. Wired hosts via Bridge FDB (exclude already seen Wi-Fi MACs)
	let fdbPortWiredCount = {};
	for (let mac in keys(fdbData.macToPort)) {
		if (byMac[mac])
			continue;
		let pdev = fdbData.macToPort[mac];
		fdbPortWiredCount[pdev] = (fdbPortWiredCount[pdev] || 0) + 1;
	}
	for (let mac in keys(fdbData.macToPort)) {
		if (byMac[mac])
			continue;
		let pdev = fdbData.macToPort[mac];
		let pinfo = fdbData.portMap[pdev];
		let shared = (fdbPortWiredCount[pdev] || 0) > 1;
		let d = netData.dhcp[mac];
		let a = netData.arp[mac];
		let al = aliases[mac];
		let entry = {
			mac,
			ip: (d && d.ip) || (a && a.ip) || '',
			dhcp_name: (d && d.name) || '',
			alias: (al && al.name) || '',
			icon: (al && al.icon) || 'auto',
			ignore_signal_warn: false,
			type: 'wired',
			online: true,
			radio: '',
			band: '有线',
			band_key: 'wired',
			ssid: '',
			ifname: pdev,
			port: pdev,
			port_label: pinfo ? pinfo.label : uc(pdev),
			port_speed: pinfo ? pinfo.speed : 0,
			shared_port: shared,
			signal_dbm: null,
			signal_avg_dbm: null,
			noise_dbm: null,
			rx_rate_mbps: (!shared && pinfo && pinfo.speed) ? pinfo.speed : null,
			tx_rate_mbps: (!shared && pinfo && pinfo.speed) ? pinfo.speed : null,
			rx_width_mhz: null,
			tx_width_mhz: null,
			rx_mcs: '',
			tx_mcs: '',
			generation: 'Ethernet',
			rx_bytes: (!shared && pinfo) ? pinfo.rx_bytes : 0,
			tx_bytes: (!shared && pinfo) ? pinfo.tx_bytes : 0,
			tx_packets: 0,
			tx_retries: 0,
			tx_failed: 0,
			connected_sec: 0,
			inactive_ms: 0,
			wmm: false
		};
		byMac[mac] = entry;
		push(list, entry);
	}

	// 3. Remaining DHCP leases not yet seen in iw or FDB (fallback e.g. non-bridge or sysroot)
	for (let mac in keys(netData.dhcp)) {
		if (byMac[mac])
			continue;
		let d = netData.dhcp[mac];
		let al = aliases[mac];
		let entry = {
			mac,
			ip: d.ip || '',
			dhcp_name: d.name || '',
			alias: (al && al.name) || '',
			icon: (al && al.icon) || 'auto',
			ignore_signal_warn: false,
			type: 'wired',
			online: true,
			radio: '',
			band: 'DHCP',
			band_key: 'wired',
			ssid: '',
			ifname: '',
			port: '',
			port_label: 'LAN',
			port_speed: 0,
			shared_port: false,
			signal_dbm: null,
			signal_avg_dbm: null,
			noise_dbm: null,
			rx_rate_mbps: null,
			tx_rate_mbps: null,
			rx_width_mhz: null,
			tx_width_mhz: null,
			rx_mcs: '',
			tx_mcs: '',
			generation: 'LAN',
			rx_bytes: 0,
			tx_bytes: 0,
			tx_packets: 0,
			tx_retries: 0,
			tx_failed: 0,
			connected_sec: 0,
			inactive_ms: 0,
			wmm: false
		};
		byMac[mac] = entry;
		push(list, entry);
	}

	// 4. Static-IP wired hosts visible in ARP table (not in iw, FDB, or DHCP; strictly exclude WAN/FM350)
	let exDevs = excludeDevs || {};
	let okLanDevs = lanDevs || {};
	for (let mac in keys(netData.arp)) {
		if (byMac[mac] || isMulticastMac(mac))
			continue;
		let a = netData.arp[mac];
		if (!a || !a.ip)
			continue;
		let dev = a.dev || '';
		if (dev != '' && exDevs[dev])
			continue;
		if (dev != '' && dev != 'br-lan' && index(dev, 'lan') < 0 && !okLanDevs[dev])
			continue;
		let al = aliases[mac];
		let entry = {
			mac,
			ip: a.ip,
			dhcp_name: '',
			alias: (al && al.name) || '',
			icon: (al && al.icon) || 'auto',
			ignore_signal_warn: false,
			type: 'wired',
			online: true,
			radio: '',
			band: '静态 IP',
			band_key: 'wired',
			ssid: '',
			ifname: dev,
			port: '',
			port_label: 'LAN',
			port_speed: 0,
			shared_port: false,
			signal_dbm: null,
			signal_avg_dbm: null,
			noise_dbm: null,
			rx_rate_mbps: null,
			tx_rate_mbps: null,
			rx_width_mhz: null,
			tx_width_mhz: null,
			rx_mcs: '',
			tx_mcs: '',
			generation: 'LAN',
			rx_bytes: 0,
			tx_bytes: 0,
			tx_packets: 0,
			tx_retries: 0,
			tx_failed: 0,
			connected_sec: 0,
			inactive_ms: 0,
			wmm: false
		};
		byMac[mac] = entry;
		push(list, entry);
	}

	// Provide legacy `name` field & attach IPv6 neighbor list
	for (let c in list) {
		c.name = c.alias || c.dhcp_name || c.ip || c.mac;
		c.ipv6 = v6Map[c.mac] || [];
	}

	return {
		clients: slice(list, 0, 256),
		total: length(list)
	};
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
	), "\x00", '');
	return m || 'ZWRT Router';
}

function readConntrackStats() {
	let count = int(trimStr(readfile(sp('/proc/sys/net/netfilter/nf_conntrack_count')) || '0'));
	let max = int(trimStr(readfile(sp('/proc/sys/net/netfilter/nf_conntrack_max')) || '0'));
	let per_ip = {};
	let protocols = { https: 0, quic: 0, dns: 0, http: 0, other: 0 };
	let sampled = 0;
	let fp = open(sp('/proc/net/nf_conntrack'), 'r');
	if (fp) {
		let lines = 0;
		let line;
		while (lines < 8000 && (line = fp.read('line')) != null && length(line) > 0) {
			if (!length(trimStr(line)))
				continue;
			lines++;
			let is_tcp = index(line, ' tcp ') >= 0;
			let is_udp = !is_tcp && index(line, ' udp ') >= 0;
			let dport = '';
			let dp = index(line, 'dport=');
			if (dp >= 0) {
				let ds = dp + 6;
				let de = index(line, ' ', ds);
				dport = de > ds ? substr(line, ds, de - ds) : trimStr(substr(line, ds));
			}
			if (is_tcp && dport == '443')
				protocols.https++;
			else if (is_udp && dport == '443')
				protocols.quic++;
			else if ((is_tcp || is_udp) && (dport == '53' || dport == '853'))
				protocols.dns++;
			else if (is_tcp && dport == '80')
				protocols.http++;
			else
				protocols.other++;

			let p = index(line, 'src=');
			if (p < 0)
				continue;
			let s = p + 4;
			let e = index(line, ' ', s);
			let ip = e > s ? substr(line, s, e - s) : trimStr(substr(line, s));
			if (length(ip) > 0)
				per_ip[ip] = (per_ip[ip] || 0) + 1;
		}
		fp.close();
		sampled = lines;
		if (count == 0 && lines > 0)
			count = lines;
	}
	return { count, max, sampled, protocols, per_ip };
}

function readBlockedMacs(u) {
	let blocked = {};
	try {
		u.foreach('firewall', 'rule', function(sec) {
			if (!sec || sec.enabled == '0')
				return;
			let nm = '' + (sec.name || '');
			if (index(nm, 'zwrt_dash_block_') != 0)
				return;
			let sm = sec.src_mac;
			if (type(sm) == 'array') {
				for (let m in sm) {
					let lm = lc(trimStr(m));
					if (length(lm) > 0) blocked[lm] = true;
				}
			} else if (type(sm) == 'string') {
				let lm = lc(trimStr(sm));
				if (length(lm) > 0) blocked[lm] = true;
			}
		});
	} catch (e) {}
	return blocked;
}

function ensureConfigFile() {
	let cfgPath = sp('/etc/config/zwrt_dash');
	if (access(cfgPath) == null) {
		try {
			writefile(cfgPath, "config prefs 'ui'\n\toption unit 'bits'\n\toption compact_topo '0'\n\toption low_power '0'\n\toption chart_style 'area'\n");
		} catch (e) {}
	}
}

const methods = {
	summary: {
		call: function() {
			let u = cursor();
			let board_name = replace(trimStr(readfile(sp('/tmp/sysinfo/board_name')) || ''), "\x00", '');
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
			let has_wizard = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-wizard.json')) != null;
			let has_behav = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-behav.json')) != null;
			let has_files = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-files.json')) != null;
			let has_pbr = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-pbr.json')) != null;
			let has_ai = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-ai.json')) != null;
			let has_store = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-store.json')) != null;
			let has_fix = access(sp('/usr/share/luci/menu.d/luci-app-zwrt-fix.json')) != null;

			let fm_dev = has_modem ? (u.get('network', 'fm350', 'device') || 'eth2') : '';
			let wan = readWanSummary(board_name, fm_dev);
			let wan6 = readWan6Summary();
			let fm350 = readFm350(fm_dev || wan.iface);
			let ports = readPhysicalPorts(board_name, fm_dev, wan.iface);

			let defIface = detectDefaultRouteIface();
			let primaryUplink = (has_modem && (fm350.active || (defIface && defIface == fm_dev))) ? 'fm350' : 'wan';
			let uplink = primaryUplink == 'fm350' ? {
				primary: 'fm350',
				iface: fm350.iface,
				label: '5G 蜂窝',
				rx_bytes: fm350.rx_bytes,
				tx_bytes: fm350.tx_bytes,
				rx_errors: fm350.rx_errors,
				tx_errors: fm350.tx_errors
			} : {
				primary: 'wan',
				iface: wan.iface,
				label: 'WAN 广域网',
				rx_bytes: wan.rx_bytes,
				tx_bytes: wan.tx_bytes,
				rx_errors: wan.rx_errors,
				tx_errors: wan.tx_errors
			};

			let up_raw = trimStr(readfile(sp('/proc/uptime')));
			let load_raw = trimStr(readfile(sp('/proc/loadavg')));
			let load_parts = split(load_raw, ' ');
			let arch = readCachedArch();
			let kernel = readCachedKernel();

			let procState = scanServiceProcs(has_openbox, has_openclash);
			let openbox_running = procState.openbox;
			let openbox_tun = access(sp('/sys/class/net/openbox-tun')) != null;
			let openclash_running = procState.openclash;

			let fastpath = u.get('turboacc', 'config', 'fastpath') || 'disabled';
			let hw_offload = u.get('turboacc', 'config', 'fastpath_fo_hw') == '1';
			let tcpcca = trimStr(readfile(sp('/proc/sys/net/ipv4/tcp_congestion_control'))) || 'cubic';

			let wifiData = readWifiAndStations(u);
			let fdbData = readBridgeFdb(ports, wifiData.fdb_raw);
			let ip6ByMac = parseIp6Neighbors(wifiData.ip6_neigh_raw);
			let netData = readDhcpAndArp();
			let dashCfg = readDashConfig(u);
			let exDevs = {};
			if (wan.iface) exDevs[wan.iface] = true;
			if (fm_dev) exDevs[fm_dev] = true;
			let lanDevs = {};
			for (let p in ports) {
				if (p.role == 'lan' && p.dev)
					lanDevs[p.dev] = true;
			}
			let unified = buildUnifiedClients(wifiData, fdbData, netData, dashCfg.aliases, ip6ByMac, exDevs, lanDevs);
			let ct = readConntrackStats();
			let blockedMap = readBlockedMacs(u);

			// Attach per-client live conntrack counts (IPv4 + IPv6), block flags & per-port wired client counts
			let wiredPerPort = {};
			for (let c in unified.clients) {
				let conns = (c.ip && ct.per_ip[c.ip]) ? ct.per_ip[c.ip] : 0;
				for (let v6 in (c.ipv6 || [])) {
					if (ct.per_ip[v6])
						conns += ct.per_ip[v6];
				}
				c.conns = conns;
				c.blocked = !!blockedMap[c.mac];
				if (c.type == 'wired' && c.port)
					wiredPerPort[c.port] = (wiredPerPort[c.port] || 0) + 1;
			}
			for (let p in ports)
				p.clients_count = wiredPerPort[p.dev] || 0;

			// Zero-fork read of cached OTA firmware, Store hot-update, Fix patch & Wizard onboarding status
			let ota_fw_update = false;
			let ota_latest = '';
			let store_hot_updates = 0;
			let fix_pending = 0;
			let fix_critical = 0;
			let wiz_completed = false;
			let wiz_role = '';
			if (has_ota) {
				let chk_raw = readfile(sp('/tmp/zwrt-ota-check.json'));
				if (chk_raw) {
					let chk = null;
					try { chk = json(chk_raw); } catch (e) {}
					if (chk) {
						if (chk.update) ota_fw_update = true;
						if (type(chk.latest) == 'string') ota_latest = trimStr(chk.latest);
					}
				}
			}
			if (has_wizard) {
				try {
					wiz_completed = (u.get('zwrt_wizard', 'main', 'completed') == '1');
					wiz_role = trimStr(u.get('zwrt_wizard', 'main', 'role') || '');
				} catch (e) {}
			}
			if (has_store || has_ota) {
				let hot_raw = readfile(sp('/tmp/zwrt-store-hotlist-cache.json'))
					|| readfile(sp('/tmp/zwrt-ota-hotlist-cache.json'));
				if (hot_raw) {
					let hot = null;
					try { hot = json(hot_raw); } catch (e) {}
					if (hot && hot.data && hot.data.updates_count != null)
						store_hot_updates = parseIntSafe(hot.data.updates_count, 0);
				}
			}
			if (has_fix) {
				let fix_raw = readfile(sp('/tmp/zwrt-fix-cache.json'));
				if (fix_raw) {
					let fx = null;
					try { fx = json(fix_raw); } catch (e) {}
					if (fx) {
						if (fx.pending_count != null) fix_pending = parseIntSafe(fx.pending_count, 0);
						if (fx.critical_count != null) fix_critical = parseIntSafe(fx.critical_count, 0);
					}
				}
			}

			return {
				version: '2.8.0',
				ts: time(),
				conntrack: {
					count: ct.count,
					max: ct.max,
					sampled: ct.sampled,
					protocols: ct.protocols
				},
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
					zwrt_theme: has_zwrt_theme,
					wizard: has_wizard,
					behav: has_behav,
					files: has_files,
					pbr: has_pbr,
					ai: has_ai,
					store: has_store,
					fix: has_fix,
					wireless: length(wifiData.radios) > 0
				},
				ota: {
					firmware_update: ota_fw_update,
					latest: ota_latest,
					hot_updates: store_hot_updates
				},
				wizard: {
					installed: has_wizard,
					completed: wiz_completed,
					role: wiz_role
				},
				store: {
					hot_updates: store_hot_updates
				},
				fix: {
					pending_count: fix_pending,
					critical_count: fix_critical
				},
				system: {
					hostname: trimStr(readfile(sp('/proc/sys/kernel/hostname'))) || 'ZWRT',
					board_name,
					model,
					arch,
					kernel,
					build_tag: readBuildTag(),
					lan_ip: readLanIp(u),
					uptime: parseIntSafe(split(up_raw, '.')[0], 0),
					load: [ load_parts[0] || '0.00', load_parts[1] || '0.00', load_parts[2] || '0.00' ],
					cpu: readCpuStat(),
					mem: readMemInfo(),
					disk: readDiskOverlay()
				},
				thermal: readThermalAndFan(),
				ports,
				uplink,
				wan,
				wan6,
				fm350,
				services: {
					openbox: openbox_running,
					openbox_tun,
					openclash: openclash_running,
					fastpath,
					hw_offload,
					tcpcca
				},
				wifi: {
					radios: wifiData.radios,
					stations: wifiData.stations
				},
				clients_count: unified.total,
				clients: unified.clients,
				aliases: dashCfg.aliases,
				prefs: dashCfg.prefs
			};
		}
	},

	set_alias: {
		args: {
			mac: 'string',
			name: 'string',
			icon: 'string',
			ignore_signal_warn: true
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let mac = lc(trimStr(args.mac || ''));
			if (!match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/))
				return { ok: false, error: 'invalid_mac' };

			let cleanName = trimStr(replace(args.name || '', /[[:cntrl:]]/g, ''));
			if (length(cleanName) > 48)
				cleanName = substr(cleanName, 0, 48);

			let icon = trimStr(args.icon || 'auto');
			if (!ALLOWED_ICONS[icon])
				icon = 'auto';

			let ignoreWarn = !!args.ignore_signal_warn;
			let sec = 'a_' + replace(mac, /:/g, '');

			ensureConfigFile();
			let u = cursor();
			try {
				if (!length(cleanName) && icon == 'auto' && !ignoreWarn) {
					u.delete('zwrt_dash', sec);
				} else {
					u.set('zwrt_dash', sec, 'alias');
					u.set('zwrt_dash', sec, 'mac', mac);
					u.set('zwrt_dash', sec, 'name', cleanName);
					u.set('zwrt_dash', sec, 'icon', icon);
					u.set('zwrt_dash', sec, 'ignore_signal_warn', ignoreWarn ? '1' : '0');
				}
				u.commit('zwrt_dash');
				return { ok: true, mac, name: cleanName, icon, ignore_signal_warn: ignoreWarn };
			} catch (e) {
				return { ok: false, error: 'uci_commit_failed' };
			}
		}
	},

	save_prefs: {
		args: {
			unit: 'string',
			compact_topo: true,
			low_power: true,
			chart_style: 'string'
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let unit = (args.unit == 'bytes') ? 'bytes' : 'bits';
			let chartStyle = (args.chart_style == 'bar') ? 'bar' : 'area';
			let compactTopo = !!args.compact_topo;
			let lowPower = !!args.low_power;

			ensureConfigFile();
			let u = cursor();
			try {
				u.set('zwrt_dash', 'ui', 'prefs');
				u.set('zwrt_dash', 'ui', 'unit', unit);
				u.set('zwrt_dash', 'ui', 'compact_topo', compactTopo ? '1' : '0');
				u.set('zwrt_dash', 'ui', 'low_power', lowPower ? '1' : '0');
				u.set('zwrt_dash', 'ui', 'chart_style', chartStyle);
				u.commit('zwrt_dash');
				return {
					ok: true,
					prefs: {
						unit,
						compact_topo: compactTopo,
						low_power: lowPower,
						chart_style: chartStyle
					}
				};
			} catch (e) {
				return { ok: false, error: 'uci_commit_failed' };
			}
		}
	},

	net_probe: {
		call: function() {
			if (SYSROOT) {
				let mockRaw = readfile(sp('/tmp/zwrt-dash-mock/net_probe.json'));
				if (mockRaw) {
					try {
						let parsed = json(mockRaw);
						if (type(parsed) == 'object')
							return parsed;
					} catch (e) {}
				}
				return {
					ok: true,
					ts: time(),
					targets: [
						{ id: 'gw', label: '默认网关', host: '10.0.0.1', ok: true, avg_ms: 1.2, loss_pct: 0 },
						{ id: 'cn_dns', label: '国内 DNS', host: '223.5.5.5', ok: true, avg_ms: 18.4, loss_pct: 0 },
						{ id: 'global', label: '国际出口', host: '1.1.1.1', ok: true, avg_ms: 42.6, loss_pct: 0 }
					]
				};
			}

			// Parse default gateway IPv4 from /proc/net/route (little-endian hex)
			let gwIp = '';
			let routeRaw = readfile(sp('/proc/net/route'));
			if (routeRaw) {
				let lines = split(routeRaw, '\n');
				for (let i = 1; i < length(lines); i++) {
					let cols = split(trimStr(lines[i]), /[ \t]+/);
					if (length(cols) >= 3 && cols[1] == '00000000' && match(cols[2], /^[0-9A-Fa-f]{8}$/) && cols[2] != '00000000') {
						let h = cols[2];
						let b1 = hex(substr(h, 6, 2));
						let b2 = hex(substr(h, 4, 2));
						let b3 = hex(substr(h, 2, 2));
						let b4 = hex(substr(h, 0, 2));
						gwIp = `${b1}.${b2}.${b3}.${b4}`;
						break;
					}
				}
			}

			let plan = [];
			if (gwIp && match(gwIp, /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/))
				push(plan, { id: 'gw', label: '默认网关', host: gwIp });
			push(plan, { id: 'cn_dns', label: '国内 DNS', host: '223.5.5.5' });
			push(plan, { id: 'global', label: '国际出口', host: '1.1.1.1' });

			let shParts = [
				'probe_one() { ' +
				'out=$(ping -c 2 -W 1 -q "$2" 2>/dev/null); ' +
				'loss=$(printf "%s\\n" "$out" | sed -n "s/.* \\([0-9][0-9]*\\)% packet loss.*/\\1/p" | head -n 1); ' +
				'avg=$(printf "%s\\n" "$out" | sed -n "s/.*= [0-9.][0-9.]*\\/\\([0-9.][0-9.]*\\)\\/.*/\\1/p" | head -n 1); ' +
				'printf "%s|%s|%s|%s\\n" "$1" "$2" "${loss:-100}" "${avg:-}"; ' +
				'}; '
			];
			for (let t in plan)
				push(shParts, `probe_one '${t.id}' '${t.host}' & `);
			push(shParts, 'wait');

			let out = runCmd(join('', shParts));
			let byId = {};
			for (let line in split(out, '\n')) {
				let parts = split(trimStr(line), '|');
				if (length(parts) >= 4) {
					let loss = parseIntSafe(parts[2], 100);
					let avg = parseFloatSafe(parts[3]);
					byId[parts[0]] = {
						ok: (loss < 100 && avg != null),
						avg_ms: avg != null ? (int(avg * 10 + 0.5) / 10) : null,
						loss_pct: loss
					};
				}
			}

			let targets = [];
			for (let t in plan) {
				let r = byId[t.id] || { ok: false, avg_ms: null, loss_pct: 100 };
				push(targets, {
					id: t.id,
					label: t.label,
					host: t.host,
					ok: r.ok,
					avg_ms: r.avg_ms,
					loss_pct: r.loss_pct
				});
			}

			return { ok: true, ts: time(), targets };
		}
	},

	wol: {
		args: {
			mac: 'string',
			iface: 'string'
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let mac = lc(trimStr(args.mac || ''));
			if (!match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/))
				return { ok: false, error: 'invalid_mac' };

			let iface = trimStr(args.iface || 'br-lan');
			if (!isSafeIface(iface))
				iface = 'br-lan';

			if (SYSROOT)
				return { ok: true, mac, iface, method: 'mock' };

			let hasEtherwake = (access('/usr/bin/etherwake') != null || access('/usr/sbin/etherwake') != null);
			if (hasEtherwake) {
				let res = trimStr(runCmd(`etherwake -i '${iface}' '${mac}' 2>&1 && echo __OK__`));
				if (index(res, '__OK__') >= 0)
					return { ok: true, mac, iface, method: 'etherwake' };
				return { ok: false, error: 'etherwake_failed', message: res };
			}

			let hasWol = (access('/usr/bin/wol') != null || access('/usr/sbin/wol') != null);
			if (hasWol) {
				let res = trimStr(runCmd(`wol '${mac}' 2>&1 && echo __OK__`));
				if (index(res, '__OK__') >= 0)
					return { ok: true, mac, iface, method: 'wol' };
				return { ok: false, error: 'wol_failed', message: res };
			}

			return { ok: false, error: 'wol_tool_missing', message: '路由器未安装 etherwake 或 wol 工具' };
		}
	},

	kick_client: {
		args: {
			mac: 'string',
			iface: 'string'
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let mac = lc(trimStr(args.mac || ''));
			if (!match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/))
				return { ok: false, error: 'invalid_mac' };

			let iface = trimStr(args.iface || '');
			if (!iface || !isSafeIface(iface))
				return { ok: false, error: 'invalid_iface' };

			if (SYSROOT)
				return { ok: true, mac, iface, method: 'mock' };

			let res = ubusCall('hostapd.' + iface, 'del_client', {
				addr: mac,
				reason: 5,
				deauth: true,
				ban_time: 30000
			});
			if (res != null)
				return { ok: true, mac, iface, ban_secs: 30 };
			return { ok: false, error: 'hostapd_kick_failed', message: '无法通知 hostapd 断开该终端（请确认接口在线）' };
		}
	},

	block_client: {
		args: {
			mac: 'string',
			block: true
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let mac = lc(trimStr(args.mac || ''));
			if (!match(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/))
				return { ok: false, error: 'invalid_mac' };

			let doBlock = !!args.block;
			let macKey = replace(mac, /:/g, '');
			let baseSec = 'zd_blk_' + macKey;
			let u = cursor();
			let zones = [ 'wan' ];
			let zSeen = { wan: true };
			try {
				u.foreach('firewall', 'forwarding', (s) => {
					let dst = trimStr(s.dest || '');
					if (s.src == 'lan' && dst && dst != 'lan' && dst != '*' && match(dst, /^[a-zA-Z0-9_]+$/) && !zSeen[dst]) {
						zSeen[dst] = true;
						push(zones, dst);
					}
				});
			} catch (e) {}

			if (doBlock) {
				for (let z in zones) {
					let secId = (z == 'wan') ? baseSec : (baseSec + '_' + z);
					u.set('firewall', secId, 'rule');
					u.set('firewall', secId, 'name', 'zwrt_dash_block_' + mac);
					u.set('firewall', secId, 'src', 'lan');
					u.set('firewall', secId, 'dest', z);
					u.set('firewall', secId, 'src_mac', mac);
					u.set('firewall', secId, 'target', 'REJECT');
					u.set('firewall', secId, 'enabled', '1');
				}
			} else {
				let toDel = [ baseSec ];
				let delSeen = {};
				delSeen[baseSec] = true;
				try {
					u.foreach('firewall', 'rule', (sec) => {
						let sn = sec['.name'] || '';
						if (!sn || delSeen[sn]) return;
						if (index(sn, baseSec + '_') == 0 || sec.name == ('zwrt_dash_block_' + mac)) {
							delSeen[sn] = true;
							push(toDel, sn);
						}
					});
				} catch (e) {}
				for (let sn in toDel)
					u.delete('firewall', sn);
			}
			u.commit('firewall');

			if (!SYSROOT) {
				let flushCmd = '/etc/init.d/firewall reload >/dev/null 2>&1';
				if (doBlock) {
					// Immediately terminate active conntrack flows & hw/sw flowtable entries for this client
					let netData = readDhcpAndArp();
					let cIp = (netData.arp[mac] && netData.arp[mac].ip) || (netData.dhcp[mac] && netData.dhcp[mac].ip) || '';
					let extra = '';
					if (cIp && match(cIp, /^[0-9.]+$/))
						extra += `; command -v conntrack >/dev/null 2>&1 && conntrack -D -s ${shellSq(cIp)} >/dev/null 2>&1 || true`;
					let ip6Map = parseIp6Neighbors(runCmd('ip -6 neigh show 2>/dev/null'));
					for (let v6 in (ip6Map[mac] || [])) {
						if (v6 && match(v6, /^[0-9a-fA-F:]+$/))
							extra += `; command -v conntrack >/dev/null 2>&1 && conntrack -D -f ipv6 -s ${shellSq(v6)} >/dev/null 2>&1 || true`;
					}
					extra += '; command -v nft >/dev/null 2>&1 && nft flush flowtable inet fw4 ft >/dev/null 2>&1 || true';
					runCmd('(' + flushCmd + extra + ') </dev/null >/dev/null 2>&1 &');
				} else {
					runCmd('(' + flushCmd + ') </dev/null >/dev/null 2>&1 &');
				}
			}

			return {
				ok: true,
				mac,
				blocked: doBlock,
				zones: doBlock ? zones : [],
				method: SYSROOT ? 'mock' : 'fw4'
			};
		}
	},

	ip_check: {
		call: function() {
			if (SYSROOT) {
				let mockRaw = readfile(sp('/tmp/zwrt-dash-mock/ip_check.json'));
				if (mockRaw) {
					try {
						let parsed = json(mockRaw);
						if (type(parsed) == 'object')
							return parsed;
					} catch (e) {}
				}
				return {
					ok: true,
					ts: time(),
					direct: { ok: true, ip: '223.104.10.1' },
					proxy: { ok: true, ip: '104.28.20.1' },
					split_active: true
				};
			}

			let fetchSh =
				'fetch_ip() { ' +
				'if command -v curl >/dev/null 2>&1; then ' +
				'  curl -fsSL -4 --connect-timeout 3 --max-time 4 "$1" 2>/dev/null || curl -fsSL -4 --connect-timeout 3 --max-time 4 "$2" 2>/dev/null; ' +
				'elif command -v uclient-fetch >/dev/null 2>&1; then ' +
				'  uclient-fetch -4 -qO- -T 4 "$1" 2>/dev/null || uclient-fetch -4 -qO- -T 4 "$2" 2>/dev/null; ' +
				'fi; ' +
				'}; ' +
				'(ip=$(fetch_ip "https://myip.ipip.net/s" "https://4.ipw.cn" | tr -d "\\r\\n "); printf "direct|%s\\n" "$ip") & ' +
				'(ip=$(fetch_ip "https://api.ipify.org" "https://icanhazip.com" | tr -d "\\r\\n "); printf "proxy|%s\\n" "$ip") & ' +
				'wait';

			let out = runCmd(fetchSh);
			let directIp = '';
			let proxyIp = '';
			for (let line in split(out, '\n')) {
				let parts = split(trimStr(line), '|');
				if (length(parts) >= 2) {
					let ip = trimStr(parts[1]);
					if (match(ip, /^[0-9a-fA-F:.]{7,45}$/)) {
						if (parts[0] == 'direct') directIp = ip;
						else if (parts[0] == 'proxy') proxyIp = ip;
					}
				}
			}
			let dOk = length(directIp) > 0;
			let pOk = length(proxyIp) > 0;
			return {
				ok: dOk || pOk,
				ts: time(),
				direct: { ok: dOk, ip: directIp },
				proxy: { ok: pOk, ip: proxyIp },
				split_active: dOk && pOk && directIp != proxyIp
			};
		}
	},

	wifi_quick_get: {
		call: function() {
			let u = cursor();
			let devBand = {};
			try {
				u.foreach('wireless', 'wifi-device', (s) => {
					let dev = s['.name'];
					if (!dev) return;
					let bk = lc(s.band || '');
					if (!bk) bk = (int(s.channel || 0) > 14) ? '5g' : '2g';
					devBand[dev] = bandLabel(bk, null);
				});
			} catch (e) {}

			let ifaces = [];
			try {
				u.foreach('wireless', 'wifi-iface', (s) => {
					let sec = s['.name'];
					if (!sec) return;
					if (s.mode && s.mode != 'ap') return;
					push(ifaces, {
						section: sec,
						device: s.device || '',
						band: devBand[s.device] || 'Wi-Fi',
						ssid: s.ssid || '',
						encryption: s.encryption || 'none',
						disabled: s.disabled == '1',
						hidden: s.hidden == '1',
						has_key: length(s.key || '') > 0
					});
				});
			} catch (e) {}
			return { ok: true, ifaces };
		}
	},

	wifi_quick_set: {
		args: {
			section: 'string',
			ssid: 'string',
			key: 'string',
			hidden: true,
			disabled: true
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let sec = trimStr(args.section || '');
			if (!sec || !match(sec, /^[a-zA-Z0-9_]+$/))
				return { ok: false, error: 'invalid_section' };

			let ssid = trimStr(args.ssid || '');
			if (length(ssid) < 1 || length(ssid) > 32 || match(ssid, /[\r\n\t]/))
				return { ok: false, error: 'invalid_ssid' };

			let key = (args.key != null) ? ('' + args.key) : '';
			if (length(key) > 0 && (length(key) < 8 || length(key) > 63 || match(key, /[\r\n]/)))
				return { ok: false, error: 'invalid_key' };

			let u = cursor();
			let found = false;
			let curEnc = 'none';
			try {
				u.foreach('wireless', 'wifi-iface', (s) => {
					if (s['.name'] == sec) {
						found = true;
						curEnc = s.encryption || 'none';
					}
				});
			} catch (e) {}
			if (!found)
				return { ok: false, error: 'section_not_found' };

			try {
				u.set('wireless', sec, 'ssid', ssid);
				u.set('wireless', sec, 'hidden', args.hidden ? '1' : '0');
				u.set('wireless', sec, 'disabled', args.disabled ? '1' : '0');
				if (length(key) > 0) {
					u.set('wireless', sec, 'key', key);
					if (!curEnc || curEnc == 'none')
						u.set('wireless', sec, 'encryption', 'psk2');
				}
				u.commit('wireless');
			} catch (e) {
				return { ok: false, error: 'uci_commit_failed' };
			}

			if (!SYSROOT)
				runCmd('(sleep 1; wifi reload) >/dev/null 2>&1 &');

			return {
				ok: true,
				section: sec,
				ssid,
				key_updated: length(key) > 0,
				hidden: !!args.hidden,
				disabled: !!args.disabled,
				method: SYSROOT ? 'mock' : 'wifi_reload'
			};
		}
	},

	led_status: {
		call: function() {
			let u = cursor();
			let enabled = (u.get('zwrt_dash', 'led', 'enabled') == '1');
			let startTime = u.get('zwrt_dash', 'led', 'start_time') || '23:00';
			let endTime = u.get('zwrt_dash', 'led', 'end_time') || '07:00';
			let manualOv = u.get('zwrt_dash', 'led', 'manual_override') || '';
			let leds = lsdir(sp('/sys/class/leds')) || [];
			let stRaw = trimStr(readfile(sp('/tmp/zwrt-ledsched.state')) || '');
			let isDark = (stRaw == 'dark') || (manualOv == 'off');
			return {
				ok: true,
				supported: length(leds) > 0,
				led_count: length(leds),
				enabled,
				start_time: startTime,
				end_time: endTime,
				manual_override: manualOv,
				is_dark: isDark
			};
		}
	},

	led_set: {
		args: {
			enabled: true,
			start_time: 'string',
			end_time: 'string',
			manual_override: 'string'
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let startTime = trimStr(args.start_time || '23:00');
			let endTime = trimStr(args.end_time || '07:00');
			let hhmmRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
			if (!match(startTime, hhmmRe) || !match(endTime, hhmmRe))
				return { ok: false, error: 'invalid_time' };

			let ov = trimStr(args.manual_override || '');
			if (ov != '' && ov != 'on' && ov != 'off')
				return { ok: false, error: 'invalid_override' };

			ensureConfigFile();
			let u = cursor();
			try {
				u.set('zwrt_dash', 'led', 'ledsched');
				u.set('zwrt_dash', 'led', 'enabled', args.enabled ? '1' : '0');
				u.set('zwrt_dash', 'led', 'start_time', startTime);
				u.set('zwrt_dash', 'led', 'end_time', endTime);
				u.set('zwrt_dash', 'led', 'manual_override', ov);
				u.commit('zwrt_dash');
			} catch (e) {
				return { ok: false, error: 'uci_commit_failed' };
			}

			if (!SYSROOT && access('/usr/bin/zwrt-ledsched') != null)
				runCmd('/usr/bin/zwrt-ledsched sync-cron >/dev/null 2>&1; /usr/bin/zwrt-ledsched apply >/dev/null 2>&1');

			return {
				ok: true,
				enabled: !!args.enabled,
				start_time: startTime,
				end_time: endTime,
				manual_override: ov,
				method: SYSROOT ? 'mock' : 'ledsched'
			};
		}
	},

	uplink_action: {
		args: {
			action: 'string'
		},
		call: function(req) {
			let args = (req && req.args) || {};
			let act = trimStr(args.action || '');
			if (act != 'wan_reconnect' && act != 'fm350_redial')
				return { ok: false, error: 'invalid_action' };

			if (SYSROOT)
				return { ok: true, action: act, method: 'mock' };

			if (act == 'wan_reconnect') {
				runCmd('(ifup wan) </dev/null >/dev/null 2>&1 &');
			} else {
				runCmd('(ubus call luci.fm350 dial "{}" || ifup fm350) </dev/null >/dev/null 2>&1 &');
			}
			return { ok: true, action: act, method: 'live' };
		}
	}
};

return {
	'luci.zwrt_dash': methods,
	'luci.ap3000m_dash': methods
};
