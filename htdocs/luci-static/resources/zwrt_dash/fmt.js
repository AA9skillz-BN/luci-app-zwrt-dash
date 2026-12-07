'use strict';
'require baseclass';

/*
 * ZWRT Dashboard v2.0 — Formatting, SVG Iconography, Spectrum & OUI Vendor Helper
 * SPDX-License-Identifier: MIT (100% original implementation)
 */

var OUI_MAP = {
	// Apple
	'000393': 'Apple', '001CB3': 'Apple', '002500': 'Apple', '0026BB': 'Apple',
	'18AF61': 'Apple', '28CFE9': 'Apple', '3C15C2': 'Apple', '40A6D9': 'Apple',
	'542696': 'Apple', '60F81D': 'Apple', '705681': 'Apple', '7831C1': 'Apple',
	'88665A': 'Apple', '908D6C': 'Apple', 'A45E60': 'Apple', 'ACBC32': 'Apple',
	'BC52B7': 'Apple', 'D02598': 'Apple', 'DC2B2A': 'Apple', 'F01898': 'Apple',
	'F45C89': 'Apple', 'FC253F': 'Apple',
	// Huawei / Honor
	'001E10': 'Huawei', '00259E': 'Huawei', '04BD70': 'Huawei', '14B968': 'Huawei',
	'283152': 'Huawei', '4846FB': 'Huawei', '70723C': 'Huawei', '88CEFA': 'Huawei',
	'AC853D': 'Huawei', 'C8D15E': 'Huawei', 'E0247F': 'Huawei', 'F4E3FB': 'Huawei',
	// Xiaomi / Redmi / Mi Home
	'0C1DAF': 'Xiaomi', '14F65A': 'Xiaomi', '28E31F': 'Xiaomi', '34CE00': 'Xiaomi',
	'508F4C': 'Xiaomi', '640980': 'Xiaomi', '7811DC': 'Xiaomi', '8CBEBE': 'Xiaomi',
	'9C99A0': 'Xiaomi', 'B0E235': 'Xiaomi', 'C40BCB': 'Xiaomi', 'D4970B': 'Xiaomi',
	'F0B429': 'Xiaomi', 'F8A45F': 'Xiaomi',
	// Samsung
	'001632': 'Samsung', '002454': 'Samsung', '183A2D': 'Samsung', '3423BA': 'Samsung',
	'5001BB': 'Samsung', '78471D': 'Samsung', '94350A': 'Samsung', 'AC5F3E': 'Samsung',
	'BC14EF': 'Samsung', 'D022BE': 'Samsung', 'E4E0C5': 'Samsung', 'F47B5E': 'Samsung',
	// OPPO / vivo / OnePlus / Realme
	'1C77F6': 'OPPO', '3C9157': 'OPPO', '849FB5': 'OPPO', 'A09351': 'OPPO',
	'10A4BE': 'vivo', '4C1A3D': 'vivo', '98E7F4': 'vivo', 'D07AB5': 'vivo',
	'94652D': 'OnePlus', 'AC3743': 'OnePlus', 'C0EEFB': 'OnePlus',
	// Google / Pixel
	'3C5AB4': 'Google', '546009': 'Google', '94EB2C': 'Google', 'F4F5D8': 'Google',
	// Intel / PC / Laptop
	'001B21': 'Intel', '3C970E': 'Intel', '4851B7': 'Intel', '6805CA': 'Intel',
	'7C7A91': 'Intel', '8C8D28': 'Intel', 'A4C3F0': 'Intel', 'B4B676': 'Intel',
	'D43B04': 'Intel', 'E4A471': 'Intel', 'F8633F': 'Intel',
	'001422': 'Dell', '18A99B': 'Dell', 'B8AC6F': 'Dell', 'F01FAF': 'Dell',
	'0021CC': 'Lenovo', '28D244': 'Lenovo', '54EE75': 'Lenovo', 'C85B76': 'Lenovo',
	'001A4B': 'HP', '3C5282': 'HP', '6C3BE5': 'HP', 'B499BA': 'HP',
	'00155D': 'Microsoft', '281878': 'Microsoft', '7C1E52': 'Microsoft',
	'000C29': 'VMware', '005056': 'VMware', '525400': 'QEMU/KVM',
	// Chips / NICs / SBCs
	'00E04C': 'Realtek', '52544C': 'Realtek', '0013EF': 'Realtek',
	'000C43': 'MediaTek', '047970': 'MediaTek',
	'B827EB': 'Raspberry Pi', 'DC4A3E': 'Raspberry Pi', 'E45F01': 'Raspberry Pi', '28CDC1': 'Raspberry Pi',
	// IoT / Smart Home / Printers
	'240AC4': 'Espressif IoT', '30AEA4': 'Espressif IoT', '7C9EBD': 'Espressif IoT',
	'A4CF12': 'Espressif IoT', 'C8C9A3': 'Espressif IoT', 'EC6260': 'Espressif IoT',
	'54EF44': 'Aqara/Lumi', '04CF8C': 'Aqara/Lumi',
	'10D561': 'Tuya IoT', 'D8F15B': 'Tuya IoT',
	'000048': 'Epson', '001E8F': 'Canon', '008077': 'Brother', '30055C': 'Brother',
	// NAS / Networking / Consoles / Media
	'001132': 'Synology', '9009D0': 'Synology',
	'00089B': 'QNAP', '245EBE': 'QNAP',
	'001D0D': 'Sony', '04766E': 'Sony', '709E29': 'PlayStation',
	'001B7A': 'Nintendo', '98B6E9': 'Nintendo', 'B8AE6E': 'Nintendo',
	'000C6E': 'ASUS', '2C4D54': 'ASUS', '50465D': 'ASUS', 'B06EBF': 'ASUS',
	'14CC20': 'TP-Link', '50C7BF': 'TP-Link', 'B0BE76': 'TP-Link', 'F4F26D': 'TP-Link',
	'0418D6': 'Ubiquiti', '18E829': 'Ubiquiti', '7483C2': 'Ubiquiti', 'F09FC2': 'Ubiquiti',
	'4C5E0C': 'MikroTik', '64D154': 'MikroTik', 'D4CA6D': 'MikroTik',
	'4419B6': 'Hikvision', 'C056E3': 'Hikvision', 'BCAD28': 'Hikvision',
	'000E58': 'Sonos', '7828CA': 'Sonos', 'B8E937': 'Sonos'
};

var ICON_CHOICES = [
	{ id: 'auto', label: '自动' },
	{ id: 'phone', label: '手机' },
	{ id: 'laptop', label: '笔记本' },
	{ id: 'desktop', label: '台式机' },
	{ id: 'tablet', label: '平板' },
	{ id: 'tv', label: '电视/盒子' },
	{ id: 'nas', label: 'NAS/服务器' },
	{ id: 'iot', label: '智能家居' },
	{ id: 'printer', label: '打印机' },
	{ id: 'game', label: '游戏机' },
	{ id: 'camera', label: '摄像头' },
	{ id: 'router', label: '路由/AP' }
];

function escHtml(s) {
	return String(s == null ? '' : s)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function fmtBytes(b) {
	var n = Math.max(0, Number(b || 0));
	if (n < 1024) return n.toFixed(0) + ' B';
	if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
	if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
	if (n < 1099511627776) return (n / 1073741824).toFixed(2) + ' GB';
	return (n / 1099511627776).toFixed(2) + ' TB';
}

function fmtRate(bytesPerSec, unit) {
	var n = Math.max(0, Number(bytesPerSec || 0));
	if (unit === 'bytes') {
		if (n < 1024) return n.toFixed(0) + ' B/s';
		if (n < 1048576) return (n / 1024).toFixed(1) + ' KB/s';
		if (n < 1073741824) return (n / 1048576).toFixed(2) + ' MB/s';
		return (n / 1073741824).toFixed(2) + ' GB/s';
	}
	var bits = n * 8;
	if (bits < 1000) return bits.toFixed(0) + ' bps';
	if (bits < 1000000) return (bits / 1000).toFixed(1) + ' Kbps';
	if (bits < 1000000000) return (bits / 1000000).toFixed(bits >= 100000000 ? 0 : (bits >= 10000000 ? 1 : 2)) + ' Mbps';
	return (bits / 1000000000).toFixed(2) + ' Gbps';
}

function fmtLinkSpeed(mbps) {
	var v = Number(mbps || 0);
	if (!v || v <= 0) return '--';
	if (v >= 1000) {
		var g = v / 1000;
		return (g === Math.floor(g) ? g.toFixed(0) : g.toFixed(1)) + ' Gbps';
	}
	return Math.round(v) + ' Mbps';
}

function fmtUptime(sec) {
	var s = Math.max(0, Math.floor(Number(sec || 0)));
	var d = Math.floor(s / 86400);
	var h = Math.floor((s % 86400) / 3600);
	var m = Math.floor((s % 3600) / 60);
	if (d > 0) return d + '天 ' + h + '时 ' + m + '分';
	if (h > 0) return h + '时 ' + m + '分';
	if (m > 0) return m + '分';
	return s + '秒';
}

function fmtInactive(ms) {
	var v = Number(ms || 0);
	if (v < 2000) return '刚刚';
	if (v < 60000) return Math.round(v / 1000) + ' 秒前';
	return Math.round(v / 60000) + ' 分钟前';
}

function fmtFastpath(sv) {
	var fp = (sv && sv.fastpath) || 'disabled';
	if (fp === 'flow_offloading') return sv.hw_offload ? '硬件卸载' : '软件卸载';
	if (fp === 'fast_classifier' || fp === 'shortcut_fe_cm') return 'Shortcut-FE';
	if (fp === 'mediatek_hnat') return 'MediaTek HNAT';
	if (fp === 'qca_nss_ecm') return 'QCA NSS';
	return '未开启';
}

function fmtClock(tsMs) {
	var d = new Date(tsMs || Date.now());
	var hh = String(d.getHours()).padStart(2, '0');
	var mm = String(d.getMinutes()).padStart(2, '0');
	var ss = String(d.getSeconds()).padStart(2, '0');
	return hh + ':' + mm + ':' + ss;
}

function isRandomizedMac(mac) {
	if (!mac || mac.length < 2) return false;
	var first = parseInt(mac.slice(0, 2), 16);
	if (isNaN(first)) return false;
	return ((first & 2) !== 0) && ((first & 1) === 0);
}

function lookupVendor(mac) {
	if (!mac) return '';
	var clean = String(mac).replace(/[^0-9a-fA-F]/g, '').toUpperCase();
	if (clean.length < 6) return '';
	return OUI_MAP[clean.slice(0, 6)] || '';
}

function resolveClientIdentity(client) {
	var mac = String((client && client.mac) || '').toLowerCase();
	var vendor = lookupVendor(mac);
	var randomized = isRandomizedMac(mac);

	if (client && client.alias) {
		return { name: client.alias, source: '备注', vendor: vendor, randomized: randomized };
	}
	if (client && client.dhcp_name) {
		return { name: client.dhcp_name, source: 'DHCP', vendor: vendor, randomized: randomized };
	}
	if (vendor) {
		return { name: vendor + ' · ' + mac.slice(-5).toUpperCase(), source: '厂商', vendor: vendor, randomized: randomized };
	}
	if (randomized) {
		return { name: '隐私设备 ' + mac.slice(-5).toUpperCase(), source: '随机 MAC', vendor: '', randomized: true };
	}
	return {
		name: (client && client.ip) || mac.toUpperCase() || '未知终端',
		source: (client && client.ip) ? 'IP' : 'MAC',
		vendor: '',
		randomized: false
	};
}

function inferDeviceIcon(client, identity) {
	if (client && client.icon && client.icon !== 'auto')
		return client.icon;
	var hay = ((identity && identity.name) + ' ' + (identity && identity.vendor) + ' ' + ((client && client.dhcp_name) || '')).toLowerCase();
	if (/iphone|android|pixel|xiaomi|redmi|huawei|honor|oppo|vivo|oneplus|galaxy|phone|mi-|mate|pura/.test(hay)) return 'phone';
	if (/ipad|tablet|matepad|mipad/.test(hay)) return 'tablet';
	if (/macbook|thinkpad|laptop|notebook|surface|xps|air|pro/.test(hay)) return 'laptop';
	if (/imac|desktop|pc|win|ubuntu|workstation|dell|lenovo|hp|intel|realtek/.test(hay)) return 'desktop';
	if (/synology|qnap|nas|pve|esxi|unraid|server|vmware|qemu|raspberry/.test(hay)) return 'nas';
	if (/appletv|tv|shield|chromecast|firetv|sonos|homepod|xiaomi-tv/.test(hay)) return 'tv';
	if (/printer|epson|canon|brother|laserjet|officejet/.test(hay)) return 'printer';
	if (/switch|ps5|ps4|playstation|xbox|steam|nintendo/.test(hay)) return 'game';
	if (/cam|hikvision|dahua|ipc/.test(hay)) return 'camera';
	if (/espressif|tuya|aqara|lumi|iot|plug|bulb|sensor|vacuum|midea|haier/.test(hay)) return 'iot';
	if (/ubiquiti|mikrotik|asus|tp-link|ap-|router|mesh/.test(hay)) return 'router';
	return (client && client.type === 'wired') ? 'desktop' : 'phone';
}

function deviceIconSvg(kind) {
	var k = kind || 'desktop';
	var paths = {
		phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><line x1="11" y1="18" x2="13" y2="18"/>',
		tablet: '<rect x="4" y="3" width="16" height="18" rx="2.2"/><circle cx="12" cy="17.5" r="0.8" fill="currentColor"/>',
		laptop: '<rect x="4" y="5" width="16" height="11" rx="1.6"/><path d="M2 18.5h20"/>',
		desktop: '<rect x="3" y="4" width="18" height="12" rx="1.8"/><path d="M8 20h8M12 16v4"/>',
		tv: '<rect x="2.5" y="4.5" width="19" height="12.5" rx="2"/><path d="M8 20h8"/>',
		nas: '<rect x="4" y="3.5" width="16" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="16" height="6.5" rx="1.6"/><circle cx="8" cy="6.8" r="0.9" fill="currentColor"/><circle cx="8" cy="16.8" r="0.9" fill="currentColor"/>',
		iot: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
		printer: '<path d="M6 9V4h12v5"/><rect x="4" y="9" width="16" height="7" rx="1.8"/><path d="M7 14h10v6H7z"/>',
		game: '<rect x="3" y="7" width="18" height="10" rx="4.5"/><path d="M7.5 12h3M9 10.5v3"/><circle cx="15.2" cy="11.2" r="0.8" fill="currentColor"/><circle cx="17" cy="12.8" r="0.8" fill="currentColor"/>',
		camera: '<path d="M4 8.5a2 2 0 0 1 2-2h9l4-2v13l-4-2H6a2 2 0 0 1-2-2z"/>',
		router: '<rect x="3" y="13" width="18" height="6.5" rx="1.8"/><path d="M7 13V7M17 13V7M6.5 16.2h2M11 16.2h2"/>'
	};
	return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[k] || paths.desktop) + '</svg>';
}

function signalClass(dbm) {
	if (dbm == null || isNaN(dbm)) return { tier: 'muted', bars: 0, label: '--' };
	var v = Number(dbm);
	if (v >= -60) return { tier: 'ok', bars: 4, label: '极佳' };
	if (v >= -68) return { tier: 'ok', bars: 3, label: '良好' };
	if (v >= -75) return { tier: 'warn', bars: 2, label: '一般' };
	return { tier: 'bad', bars: 1, label: '较弱' };
}

function signalBarsSvg(bars, tier) {
	var heights = [4, 7, 10, 13];
	var cls = tier === 'bad' ? 'var(--zd-bad)' : (tier === 'warn' ? 'var(--zd-warn)' : 'var(--zd-ok)');
	var out = '<svg class="zd-sig-svg" viewBox="0 0 18 14" aria-hidden="true">';
	for (var i = 0; i < 4; i++) {
		var on = i < bars;
		var h = heights[i];
		out += '<rect x="' + (i * 4.5) + '" y="' + (14 - h) + '" width="3" height="' + h + '" rx="1" fill="' + (on ? cls : 'var(--zd-track)') + '"/>';
	}
	out += '</svg>';
	return out;
}

function spectrumRange(bandKey) {
	if (bandKey === '2g') return { min: 2400, max: 2495, labelMin: '2400', labelMax: '2495 MHz' };
	if (bandKey === '6g') return { min: 5925, max: 7125, labelMin: '5925', labelMax: '7125 MHz' };
	return { min: 5150, max: 5895, labelMin: '5150', labelMax: '5895 MHz' };
}

function encryptionMeta(enc) {
	var s = String(enc || 'none').toLowerCase();
	if (s === 'none' || !s) return { label: '开放网络', weak: true };
	if (/tkip|wep/.test(s)) return { label: s.toUpperCase() + ' (偏弱)', weak: true };
	if (/sae-mixed/.test(s)) return { label: 'WPA2/WPA3', weak: false };
	if (/sae/.test(s)) return { label: 'WPA3-SAE', weak: false };
	if (/psk2/.test(s)) return { label: 'WPA2-PSK', weak: false };
	if (/psk/.test(s)) return { label: 'WPA-PSK', weak: true };
	return { label: enc, weak: false };
}

return baseclass.extend({
	ICON_CHOICES: ICON_CHOICES,
	escHtml: escHtml,
	fmtBytes: fmtBytes,
	fmtRate: fmtRate,
	fmtLinkSpeed: fmtLinkSpeed,
	fmtUptime: fmtUptime,
	fmtInactive: fmtInactive,
	fmtFastpath: fmtFastpath,
	fmtClock: fmtClock,
	isRandomizedMac: isRandomizedMac,
	lookupVendor: lookupVendor,
	resolveClientIdentity: resolveClientIdentity,
	inferDeviceIcon: inferDeviceIcon,
	deviceIconSvg: deviceIconSvg,
	signalClass: signalClass,
	signalBarsSvg: signalBarsSvg,
	spectrumRange: spectrumRange,
	encryptionMeta: encryptionMeta
});
