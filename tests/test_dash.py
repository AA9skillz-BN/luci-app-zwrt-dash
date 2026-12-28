"""Automated regression tests for standalone AA9skillz-BN/luci-app-zwrt-dash v2.0."""
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
MAKE = shutil.which("make")
UCODE = os.environ.get("UCODE_TEST_BIN") or shutil.which("ucode")
UCODE_LIB = os.environ.get("UCODE_LIB_DIR")

MODULE_FILES = (
    "htdocs/luci-static/resources/zwrt_dash/fmt.js",
    "htdocs/luci-static/resources/zwrt_dash/motion.js",
    "htdocs/luci-static/resources/zwrt_dash/model.js",
    "htdocs/luci-static/resources/zwrt_dash/charts.js",
    "htdocs/luci-static/resources/zwrt_dash/topology.js",
    "htdocs/luci-static/resources/zwrt_dash/clients.js",
    "htdocs/luci-static/resources/zwrt_dash/drawer.js",
    "htdocs/luci-static/resources/view/zwrt-dash/overview.js",
)


class ZwrtDashTests(unittest.TestCase):
    def test_package_layout_makefile_menu_acl_and_assets(self):
        makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
        self.assertIn("PKG_NAME:=luci-app-zwrt-dash", makefile)
        self.assertIn("PKG_VERSION:=2.9.0", makefile)
        self.assertIn("+ucode-mod-fs", makefile)
        self.assertIn("+ucode-mod-uci", makefile)
        self.assertIn("+ucode-mod-ubus", makefile)
        self.assertIn("Package/$(PKG_NAME)/prerm", makefile)
        self.assertIn("# zwrt-ledsched", makefile)
        # Guard against ucode regex/method syntax errors and GNU sed extensions
        for uc_path in (ROOT / "root").rglob("*.uc"):
            uc_text = uc_path.read_text(encoding="utf-8")
            self.assertNotIn("/\\x00/", uc_text)
            self.assertNotIn("/\\x00/g", uc_text)
            self.assertNotIn("(?:", uc_text)
            self.assertIsNone(re.search(r"/[^/\n]*\[[^\]]*\\[sdw]", uc_text), f"{uc_path.name} has POSIX-invalid \\[sdw] inside [...]")
            for js_meth in (".toUpperCase(", ".toLowerCase(", ".startsWith(", ".endsWith(", ".includes("):
                self.assertNotIn(js_meth, uc_text, f"{uc_path.name} uses JS method {js_meth}")
            self.assertNotIn("\\?", uc_text, "BusyBox sed BRE rejects \\?; use \\{0,1\\}")
            self.assertNotIn("\\+", uc_text, "BusyBox sed BRE rejects \\+; use [0-9][0-9]*")
        self.assertIn("CONFLICTS:=luci-app-ap3000m-dash", makefile)
        self.assertIn("PKGARCH:=all", makefile)
        self.assertNotIn("$$f", makefile, "Must not use shell $$var loops inside OpenWrt BuildPackage install")

        for token in (
            "overview.js",
            "overview.css",
            "ap3000m-model.png",
            "fmt.js",
            "motion.js",
            "model.js",
            "charts.js",
            "topology.js",
            "clients.js",
            "drawer.js",
            "luci-app-zwrt-dash.json",
            "zwrt-dash.uc",
            "zwrt_dash",
            "luci-app-zwrt-dash",
            "95-zwrt-dash",
            "zwrt-ledsched",
        ):
            self.assertIn(token, makefile)

        png = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/ap3000m-model.png").read_bytes()
        self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))

        css = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.css").read_text(encoding="utf-8")
        clean_css = re.sub(r"/\*[\s\S]*?\*/", "", css)
        self.assertEqual(clean_css.count("{"), clean_css.count("}"))
        self.assertNotIn("backdrop-filter", clean_css, "RF-5: overview.css must have ZERO backdrop-filter rules")
        self.assertNotIn("#333", clean_css)
        self.assertNotIn("#e6e6e6", clean_css)
        self.assertIn(':root[data-theme="dark"] .dt-page.zd-page', css)
        self.assertIn("html.dark .dt-page.zd-page", css)
        for css_tok in (
            ".zd-bento-insights",
            ".zd-bento-insights.is-single",
            ".zd-hm-cell",
            ".zd-hm-cell.is-down",
            ".zd-radar-node",
            ".zd-radar-body",
            ".zd-ct-donut",
            ".zd-top-cli-row",
            "min-width: 1px",
            'html[data-aurora-motion="off"]',
            "prefers-reduced-motion",
        ):
            self.assertIn(css_tok, css)
        self.assertRegex(css, r"\.zd-quality-host\s*\{[^}]*padding:\s*12px\s+16px\s+14px")
        self.assertRegex(css, r"\.zd-ct-grid\s*\{[^}]*padding:\s*12px\s+16px\s+14px")

        ov_js = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.js").read_text(encoding="utf-8")
        for tok in (
            "?v=2.9.0",
            "admin/zwrt-store",
            "admin/system/zwrt-fix",
            "admin/system/zwrt-wizard",
            "data.store",
            "data.fix",
            "data.wizard",
            "fm.available",
            "fm.active",
            "ota.latest",
            "_zdClickBound",
            "destroyTopology",
            "destroyCharts",
            "pollInFlight",
            "utf8ByteLength",
            'data-zd="quality-host"',
            'data-zd="insights-row"',
            'data-zd="radar-host"',
            'data-zd="conntrack-host"',
            "renderQualityHeatmap",
            "renderWifiRadar",
            "renderConntrackInsights",
            "is-single",
        ):
            self.assertIn(tok, ov_js)
        self.assertNotIn("lanesBusy", ov_js, "lanes update imperatively; hover-freeze guard must be removed")
        self.assertNotIn("radarBusy", ov_js, "radar preserves hover MAC; hover-freeze guard must be removed")
        self.assertNotIn("fm.present", ov_js)
        self.assertNotIn("fm.online", ov_js)
        self.assertNotIn("v2.6", ov_js)

        drawer_js = (ROOT / "htdocs/luci-static/resources/zwrt_dash/drawer.js").read_text(encoding="utf-8")
        self.assertNotIn("c.iface", drawer_js, "RF-5: drawer Kick button must use c.ifname, not c.iface")
        self.assertIn("c.ifname", drawer_js)
        self.assertNotIn("admin/network/fm350", drawer_js, "RF-5: 5G drawer must link to admin/modem/fm350/overview")
        self.assertIn("admin/modem/fm350/overview", drawer_js)
        self.assertIn("admin/network/zwrt-behav", drawer_js)
        self.assertIn("c.ipv6", drawer_js)

        menu = json.loads((ROOT / "root/usr/share/luci/menu.d/luci-app-zwrt-dash.json").read_text(encoding="utf-8"))
        self.assertEqual(menu["admin/status/dashboard"]["order"], 0)
        self.assertEqual(menu["admin/status/dashboard"]["action"]["path"], "zwrt-dash/overview")
        self.assertEqual(menu["admin/status/dashboard"]["depends"]["acl"], ["luci-app-zwrt-dash"])

        acl = json.loads((ROOT / "root/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json").read_text(encoding="utf-8"))
        ubus_read = acl["luci-app-zwrt-dash"]["read"]["ubus"]
        ubus_write = acl["luci-app-zwrt-dash"]["write"]["ubus"]
        self.assertIn("summary", ubus_read["luci.zwrt_dash"])
        self.assertIn("ip_check", ubus_read["luci.zwrt_dash"])
        self.assertIn("wifi_quick_get", ubus_read["luci.zwrt_dash"])
        self.assertIn("led_status", ubus_read["luci.zwrt_dash"])
        self.assertIn("summary", ubus_read["luci.ap3000m_dash"])
        self.assertIn("set_alias", ubus_write["luci.zwrt_dash"])
        self.assertIn("save_prefs", ubus_write["luci.zwrt_dash"])
        self.assertIn("block_client", ubus_write["luci.zwrt_dash"])
        self.assertIn("wifi_quick_set", ubus_write["luci.zwrt_dash"])
        self.assertIn("led_set", ubus_write["luci.zwrt_dash"])
        self.assertIn("uplink_action", ubus_write["luci.zwrt_dash"])

        for sh_rel in (
            "root/etc/uci-defaults/95-zwrt-dash",
            "root/usr/bin/zwrt-ledsched",
            "root/etc/init.d/zwrt-ledsched",
        ):
            sh = subprocess.run(["sh", "-n", str(ROOT / sh_rel)], capture_output=True, text=True)
            self.assertEqual(sh.returncode, 0, f"{sh_rel}: {sh.stderr}")

    @unittest.skipUnless(MAKE, "GNU make required")
    def test_makefile_openwrt_buildpackage_install_harness(self):
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            inc = td / "include"
            inc.mkdir()
            stage = td / "stage"
            stage.mkdir()
            (td / "rules.mk").write_text(
                "INSTALL_DIR:=install -d -m 0755\n"
                "INSTALL_DATA:=install -m 0644\n"
                "INSTALL_CONF:=install -m 0600\n"
                "INSTALL_BIN:=install -m 0755\n",
                encoding="utf-8",
            )
            (inc / "package.mk").write_text(
                "define BuildPackage\n"
                "test-install:\n"
                "\t$(call Package/$(1)/install,$(STAGE_DIR))\n"
                "endef\n",
                encoding="utf-8",
            )
            res = subprocess.run(
                [
                    MAKE,
                    "-C",
                    str(ROOT),
                    f"TOPDIR={td}",
                    f"INCLUDE_DIR={inc}",
                    f"STAGE_DIR={stage}",
                    "test-install",
                ],
                capture_output=True,
                text=True,
            )
            self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
            expected = [
                "www/luci-static/resources/view/zwrt-dash/overview.js",
                "www/luci-static/resources/view/zwrt-dash/overview.css",
                "www/luci-static/resources/view/zwrt-dash/ap3000m-model.png",
                "www/luci-static/resources/zwrt_dash/fmt.js",
                "www/luci-static/resources/zwrt_dash/motion.js",
                "www/luci-static/resources/zwrt_dash/model.js",
                "www/luci-static/resources/zwrt_dash/charts.js",
                "www/luci-static/resources/zwrt_dash/topology.js",
                "www/luci-static/resources/zwrt_dash/clients.js",
                "www/luci-static/resources/zwrt_dash/drawer.js",
                "usr/share/luci/menu.d/luci-app-zwrt-dash.json",
                "usr/share/rpcd/acl.d/luci-app-zwrt-dash.json",
                "usr/share/rpcd/ucode/zwrt-dash.uc",
                "etc/config/zwrt_dash",
                "lib/upgrade/keep.d/luci-app-zwrt-dash",
                "etc/uci-defaults/95-zwrt-dash",
                "usr/bin/zwrt-ledsched",
                "etc/init.d/zwrt-ledsched",
            ]
            for rel in expected:
                self.assertTrue((stage / rel).is_file(), f"Missing installed file: {rel}")

    def test_frontend_js_syntax_and_contracts(self):
        for rel in MODULE_FILES:
            fp = ROOT / rel
            self.assertTrue(fp.is_file(), f"Missing JS file: {rel}")
            if NODE:
                res = subprocess.run([NODE, "--check", str(fp)], capture_output=True, text=True)
                self.assertEqual(res.returncode, 0, f"{rel}: {res.stderr}")

        js = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.js").read_text(encoding="utf-8")
        for token in (
            "object: 'luci.zwrt_dash'",
            "view/zwrt-dash/overview.css",
            "view/zwrt-dash/ap3000m-model.png",
            "caps.turboacc_path",
            "caps.fan_path",
            "caps.ota_path",
            "zwrt_dash.topology",
            "zwrt_dash.drawer",
            "zwrt_dash.clients",
            "zwrt.dash.snapshot.v2",
            "typeof sessionStorage",
            "openWifiQuickModal",
            "openLedModal",
            "callWifiQuickSet",
            "callLedSet",
            "trigger5gRedial",
            "runQuickAction",
            "zwrt:quick-action",
        ):
            self.assertIn(token, js)

        uc = (ROOT / "root/usr/share/rpcd/ucode/zwrt-dash.uc").read_text(encoding="utf-8")
        self.assertIn("FM350_CACHE_FILE", uc)
        self.assertIn("function ubusCall(", uc)
        self.assertIn("function scanServiceProcs(", uc)
        self.assertIn("version: '2.8.0'", uc)
        self.assertIn("luci.fm350 dial", uc)
        self.assertNotIn("luci.fm350 reconnect", uc)
        self.assertIn("uclient-fetch -4", uc)
        self.assertIn("/tmp/zwrt-fan/state.json", uc)
        self.assertIn("临时覆写", uc)
        self.assertIn("conntrack -D", uc)
        self.assertIn("conntrack -D -f ipv6 -s", uc, "Imp #10: block_client must flush IPv6 conntrack flows too")
        self.assertIn("fts > 0", uc, "Imp #11: state.json must require valid ts > 0")
        self.assertNotIn("index(dev, 'eth') < 0", uc, "Imp #13: ARP-only wired fallback must not admit WAN/FM350 eth* devices")
        self.assertIn("protocols", uc)
        self.assertIn("sampled", uc)
        self.assertIn("length(line) > 0", uc, "ucode fp.read('line') returns empty string '' on EOF")
        self.assertNotIn("(?:", uc, "ucode uses POSIX ERE; PCRE non-capturing groups fail")

    @unittest.skipUnless(NODE, "node runtime required")
    def test_frontend_model_and_fmt_logic_in_node(self):
        script = f"""
const fs = require('fs');
const assert = require('assert');
function loadLuciMod(relPath, deps) {{
	const src = fs.readFileSync('{ROOT}/' + relPath, 'utf8');
	const keys = Object.keys(deps);
	const vals = keys.map(k => deps[k]);
	const fn = new Function(...keys, src);
	return fn(...vals);
}}
const baseclass = {{ extend: (obj) => obj }};
const zfmt = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/fmt.js', {{ baseclass }});
assert.strictEqual(zfmt.lookupVendor('a4:5e:60:11:22:33'), 'Apple');
assert.strictEqual(zfmt.isRandomizedMac('02:aa:bb:cc:dd:ee'), true);
assert.strictEqual(zfmt.isRandomizedMac('a4:5e:60:11:22:33'), false);
assert.strictEqual(zfmt.fmtRate(12500000, 'bits'), '100 Mbps');
assert.strictEqual(zfmt.fmtRate(1048576, 'bytes'), '1.00 MB/s');

const idRand = zfmt.resolveClientIdentity({{ mac: '02:00:5e:00:53:07' }});
assert.strictEqual(idRand.source, '随机 MAC');

const zmodel = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/model.js', {{ baseclass, zfmt }});
const store = zmodel.createStore();
const basePayload = {{
	capabilities: {{ modem: true, fan: true, turboacc: true, turboacc_path: 'admin/network/zwrt-turboacc' }},
	system: {{ hostname: 'AP3000M', model: 'AirPi AP3000M', uptime: 3600, load: ['0.20','0.15','0.10'], cpu: {{ total: 1000, idle: 800, cores: 2 }}, mem: {{ total_kb: 512000, avail_kb: 320000, used_kb: 192000, used_pct: 37, cached_kb: 64000, buffers_kb: 12000 }}, disk: {{ mount: '/overlay', total_kb: 500000, used_kb: 50000, avail_kb: 450000, used_pct: 10 }} }},
	thermal: {{ cpu_c: 48.2, wifi_c: 51.0, has_fan: true, fan_pwm: 90, fan_pct: 35, fan_mode: 'auto', fan_mode_cn: '智能', fan_daemon: true }},
	ports: [ {{ dev: 'eth0', label: '2.5G LAN', role: 'lan', up: true, speed: 2500, rx_bytes: 1000, tx_bytes: 2000, rx_errors: 0, tx_errors: 0, rx_dropped: 0, tx_dropped: 0 }} ],
	uplink: {{ primary: 'fm350', iface: 'eth2', label: '5G 蜂窝', rx_bytes: 10000, tx_bytes: 5000, rx_errors: 0, tx_errors: 0 }},
	wan: {{ iface: 'eth1', up: false, rx_bytes: 0, tx_bytes: 0 }},
	fm350: {{ available: true, active: true, operator: '中国电信', rat: '5G NR SA', band: 'N78', bandwidth: '100MHz', rsrp: -82, sinr: 18, rsrq: -10, modem_c: 46.5, rx_bytes: 10000, tx_bytes: 5000 }},
	services: {{ fastpath: 'flow_offloading', hw_offload: true, tcpcca: 'bbr' }},
	wifi: {{ radios: [ {{ device: 'radio1', band: '5 GHz', band_key: '5g', up: true, channel: 36, freq_mhz: 5180, width_mhz: 80, generation: 'Wi-Fi 6', rx_bytes: 1000, tx_bytes: 5000, ifaces: [ {{ ifname: 'phy1-ap0', ssid: 'ZWRT-5G', up: true }} ] }} ], stations: 2 }},
	clients: [
		{{ mac: 'a4:5e:60:11:22:33', ip: '192.168.10.20', dhcp_name: 'MacBook-Pro', type: 'wifi', radio: 'radio1', band: '5 GHz', band_key: '5g', ssid: 'ZWRT-5G', signal_dbm: -52, tx_rate_mbps: 1201, rx_rate_mbps: 864, generation: 'Wi-Fi 6', tx_bytes: 10000, rx_bytes: 2000, tx_packets: 1000, tx_retries: 10, tx_failed: 0 }},
		{{ mac: '02:00:5e:00:53:07', ip: '192.168.10.21', type: 'wifi', radio: 'radio1', band: '5 GHz', band_key: '5g', ssid: 'ZWRT-5G', signal_dbm: -79, tx_rate_mbps: 144, generation: 'Wi-Fi 4', tx_bytes: 500, rx_bytes: 200, tx_packets: 200, tx_retries: 15, tx_failed: 0 }}
	]
}};
const d1 = store.ingest(basePayload);
assert.strictEqual(d1.health.attentionCount, 1);
assert.strictEqual(d1.health.tone, 'warn');
assert.strictEqual(d1.clients[0]._exp.score, 100);
assert.ok(d1.clients[1]._exp.score < 70);
const ins = zmodel.computeRadioInsight(basePayload.wifi.radios[0], d1.clients, 0, 0);
assert.strictEqual(ins.tone, 'warn');
const storageFallback = d1.health.cards.find(c => c.id === 'storage');
assert.strictEqual(storageFallback.action.path, 'admin/network/zwrt-turboacc');
const withFiles = JSON.parse(JSON.stringify(basePayload));
withFiles.capabilities.files = true;
const dFiles = store.ingest(withFiles);
const storageFiles = dFiles.health.cards.find(c => c.id === 'storage');
assert.strictEqual(storageFiles.action.path, 'admin/system/zwrt-files');

// Task 2: evaluateQualitySample & qualityHist ring buffer
assert.strictEqual(typeof zmodel.evaluateQualitySample, 'function');
const qOk = zmodel.evaluateQualitySample(basePayload, {{ nowMs: 1000, cpuPct: 20, upRx: 1000, upTx: 500, errDelta: 0 }});
assert.strictEqual(qOk.level, 'ok');
assert.ok(qOk.reason.includes('SINR 18 dB'));

const pDown5g = JSON.parse(JSON.stringify(basePayload));
pDown5g.fm350.active = false;
assert.strictEqual(zmodel.evaluateQualitySample(pDown5g, {{ nowMs: 2000, cpuPct: 10, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'down');

const pDownWan = JSON.parse(JSON.stringify(basePayload));
pDownWan.uplink.primary = 'wan';
pDownWan.wan.up = false;
assert.strictEqual(zmodel.evaluateQualitySample(pDownWan, {{ nowMs: 3000, cpuPct: 10, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'down');

// warn branches
assert.strictEqual(zmodel.evaluateQualitySample(basePayload, {{ nowMs: 4000, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 2 }}).level, 'warn');
const pWarnSinr = JSON.parse(JSON.stringify(basePayload));
pWarnSinr.fm350.sinr = 8;
assert.strictEqual(zmodel.evaluateQualitySample(pWarnSinr, {{ nowMs: 4100, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'warn');
const pWarnRsrp = JSON.parse(JSON.stringify(basePayload));
pWarnRsrp.fm350.rsrp = -105;
assert.strictEqual(zmodel.evaluateQualitySample(pWarnRsrp, {{ nowMs: 4200, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'warn');
assert.strictEqual(zmodel.evaluateQualitySample(basePayload, {{ nowMs: 4300, cpuPct: 78, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'warn');
const pWarnCt = JSON.parse(JSON.stringify(basePayload));
pWarnCt.conntrack = {{ count: 800, max: 1000 }};
assert.strictEqual(zmodel.evaluateQualitySample(pWarnCt, {{ nowMs: 4400, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'warn');

// bad branches
assert.strictEqual(zmodel.evaluateQualitySample(basePayload, {{ nowMs: 5000, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 5 }}).level, 'bad');
const pBadSinr = JSON.parse(JSON.stringify(basePayload));
pBadSinr.fm350.sinr = 2;
assert.strictEqual(zmodel.evaluateQualitySample(pBadSinr, {{ nowMs: 5100, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'bad');
const pBadRsrp = JSON.parse(JSON.stringify(basePayload));
pBadRsrp.fm350.rsrp = -115;
assert.strictEqual(zmodel.evaluateQualitySample(pBadRsrp, {{ nowMs: 5200, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'bad');
assert.strictEqual(zmodel.evaluateQualitySample(basePayload, {{ nowMs: 5300, cpuPct: 95, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'bad');
const pBadCt = JSON.parse(JSON.stringify(basePayload));
pBadCt.conntrack = {{ count: 910, max: 1000 }};
assert.strictEqual(zmodel.evaluateQualitySample(pBadCt, {{ nowMs: 5400, cpuPct: 20, upRx: 0, upTx: 0, errDelta: 0 }}).level, 'bad');

// Review Focus #2: uplink failover & counter reset underflow protection
const qStore = zmodel.createStore();
const s1 = JSON.parse(JSON.stringify(basePayload));
s1.uplink.iface = 'eth2'; s1.uplink.rx_errors = 100; s1.uplink.tx_errors = 0;
const r1 = qStore.ingest(s1);
assert.strictEqual(r1.qualityHist.length, 1);
assert.strictEqual(r1.qualityHist[0].errDelta, 0);

const s2 = JSON.parse(JSON.stringify(s1));
s2.uplink.rx_errors = 10; // counter reset downward
const r2 = qStore.ingest(s2);
assert.strictEqual(r2.qualityHist[1].errDelta, 0);
assert.strictEqual(r2.qualityHist[1].level, 'ok');

const s3 = JSON.parse(JSON.stringify(s1));
s3.uplink.primary = 'wan'; s3.uplink.iface = 'eth1'; s3.wan.up = true; s3.uplink.rx_errors = 50;
const r3 = qStore.ingest(s3);
assert.strictEqual(r3.qualityHist[2].errDelta, 0);
assert.strictEqual(r3.qualityHist[2].level, 'ok');

const s4 = JSON.parse(JSON.stringify(s3));
s4.uplink.rx_errors = 56;
const r4 = qStore.ingest(s4);
assert.strictEqual(r4.qualityHist[3].errDelta, 6);
assert.strictEqual(r4.qualityHist[3].level, 'bad');

for (let n = 0; n < 120; n++) qStore.ingest(s3);
const rCap = qStore.ingest(s3);
assert.strictEqual(rCap.qualityHist.length, zmodel.MAX_SAMPLES);
assert.strictEqual(rCap.qualityHist.length, rCap.tsHist.length);

// RF-5: fix.critical_count > 0 escalates Hero Health to bad/attention
const pFixCrit = JSON.parse(JSON.stringify(basePayload));
pFixCrit.clients = [basePayload.clients[0]]; // clean clients
pFixCrit.fix = {{ pending_count: 2, critical_count: 1 }};
const dFix = zmodel.createStore().ingest(pFixCrit);
assert.strictEqual(dFix.health.tone, 'bad', 'critical fix patches must escalate health tone to bad');
assert.ok(dFix.health.attentionCount >= 1);
assert.ok(dFix.health.attention.some(a => a.text.includes('高危')));

// RF-5: drawer.js renders Kick button via c.ifname, 5G link admin/modem/fm350/overview, zwrt-behav link & IPv6
const zcharts = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/charts.js', {{ baseclass, zfmt }});
const ztopo = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/topology.js', {{ baseclass, zfmt }});
const mockDoc = {{
	createElement: () => ({{
		className: '', innerHTML: '', attrs: {{}},
		classList: {{ add() {{}}, remove() {{}}, toggle() {{}} }},
		setAttribute(k, v) {{ this.attrs[k] = v; }},
		addEventListener() {{}},
		querySelector: () => null,
		querySelectorAll: () => [],
		appendChild() {{}}
	}}),
	addEventListener() {{}},
	removeEventListener() {{}}
}};
const mockL = {{ url: (p) => '/cgi-bin/luci/' + p }};
const zdrawer = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/drawer.js', {{ baseclass, zfmt, zcharts, ztopo, document: mockDoc, L: mockL }});
const panels = [];
const host = {{ appendChild(el) {{ panels.push(el); }} }};
const drw = zdrawer.createDrawer(host, {{}});
const dSample = JSON.parse(JSON.stringify(basePayload));
dSample.capabilities.behav = true;
dSample.clients[0].ifname = 'phy1-ap0';
dSample.clients[0].ipv6 = ['240e:1234::50'];
const derSample = zmodel.createStore().ingest(dSample);
drw.open('client', 'a4:5e:60:11:22:33', dSample, derSample, {{ unit: 'bits' }});
const clientHtml = panels[1].innerHTML;
assert.ok(clientHtml.includes('data-kick-iface="phy1-ap0"'), 'Kick button must render from c.ifname');
assert.ok(clientHtml.includes('admin/network/zwrt-behav'), 'Client drawer must link to admin/network/zwrt-behav');
assert.ok(clientHtml.includes('240e:1234::50'), 'Client drawer must display IPv6 address');
drw.open('uplink_5g', '', dSample, derSample, {{ unit: 'bits' }});
assert.ok(panels[1].innerHTML.includes('admin/modem/fm350/overview'), '5G drawer must link to admin/modem/fm350/overview');
console.log('NODE_LOGIC_OK');
"""
        res = subprocess.run([NODE, "-e", script], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("NODE_LOGIC_OK", res.stdout)

    @unittest.skipUnless(NODE, "node runtime required")
    def test_batch1_svg_charts_in_node(self):
        script = f"""
const fs = require('fs');
const assert = require('assert');
function loadLuciMod(relPath, deps) {{
	const src = fs.readFileSync('{ROOT}/' + relPath, 'utf8');
	const keys = Object.keys(deps);
	const vals = keys.map(k => deps[k]);
	const fn = new Function(...keys, src);
	return fn(...vals);
}}
const baseclass = {{ extend: (obj) => obj }};
const zfmt = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/fmt.js', {{ baseclass }});
const zcharts = loadLuciMod('htdocs/luci-static/resources/zwrt_dash/charts.js', {{ baseclass, zfmt }});

function makeBox() {{
	return {{
		innerHTML: '',
		querySelector: () => null,
		querySelectorAll: () => [],
		addEventListener: () => {{}}
	}};
}}

assert.strictEqual(typeof zcharts.computeRadarLayout, 'function');
assert.strictEqual(typeof zcharts.renderWifiRadar, 'function');
assert.strictEqual(typeof zcharts.renderQualityHeatmap, 'function');
assert.strictEqual(typeof zcharts.renderConntrackInsights, 'function');

// 1. computeRadarLayout: determinism, exact threshold radii, weak flag, band filter & repulsion
const thresholdClients = [
	{{ mac: 'aa:bb:cc:dd:ee:01', type: 'wifi', band_key: '5g', band: '5 GHz', ssid: 'ZWRT-5G', signal_dbm: -55, _id: {{ name: 'A' }}, _exp: {{ score: 98, label: '极佳', tier: 'ok' }} }},
	{{ mac: 'aa:bb:cc:dd:ee:02', type: 'wifi', band_key: '5g', band: '5 GHz', ssid: 'ZWRT-5G', signal_dbm: -70, _id: {{ name: 'B' }}, _exp: {{ score: 82, label: '良好', tier: 'ok' }} }},
	{{ mac: 'aa:bb:cc:dd:ee:03', type: 'wifi', band_key: '2g', band: '2.4 GHz', ssid: 'ZWRT-2G', signal_dbm: -85, _id: {{ name: 'C' }}, _exp: {{ score: 45, label: '较弱', tier: 'bad' }} }},
	{{ mac: 'aa:bb:cc:dd:ee:04', type: 'wifi', band_key: '2g', band: '2.4 GHz', ssid: 'ZWRT-2G', signal_dbm: -79, ignore_signal_warn: true, _id: {{ name: 'IoT' }}, _exp: {{ score: 62, label: '一般', tier: 'warn' }} }},
	{{ mac: 'aa:bb:cc:dd:ee:05', type: 'wired', _id: {{ name: 'NAS' }}, _exp: {{ score: 98, label: '极佳', tier: 'ok' }} }}
];
const lay1 = zcharts.computeRadarLayout(thresholdClients, {{ bandFilter: 'all', activeBands: ['5g', '2g'] }});
const lay2 = zcharts.computeRadarLayout(thresholdClients, {{ bandFilter: 'all', activeBands: ['5g', '2g'] }});
assert.strictEqual(lay1.nodes.length, 4);
assert.deepStrictEqual(lay1.nodes.map(n => [n.mac, n.x, n.y]), lay2.nodes.map(n => [n.mac, n.x, n.y]));
const n55 = lay1.nodes.find(n => n.mac === 'aa:bb:cc:dd:ee:01');
const n70 = lay1.nodes.find(n => n.mac === 'aa:bb:cc:dd:ee:02');
const n85 = lay1.nodes.find(n => n.mac === 'aa:bb:cc:dd:ee:03');
const nIot = lay1.nodes.find(n => n.mac === 'aa:bb:cc:dd:ee:04');
assert.ok(Math.abs(n55.r - 35) <= 0.6, 'r(-55)=' + n55.r);
assert.ok(Math.abs(n70.r - 70) <= 0.6, 'r(-70)=' + n70.r);
assert.ok(Math.abs(n85.r - 104) <= 0.6, 'r(-85)=' + n85.r);
assert.strictEqual(n85.weak, true);
assert.strictEqual(nIot.weak, false);
assert.strictEqual(lay1.counts.strong, 1);
assert.strictEqual(lay1.counts.good, 1);
assert.strictEqual(lay1.counts.weak, 2);

const lay2g = zcharts.computeRadarLayout(thresholdClients, {{ bandFilter: '2g', activeBands: ['5g', '2g'] }});
assert.strictEqual(lay2g.nodes.length, 2);
assert.ok(lay2g.nodes.every(n => n.bandKey === '2g'));

// Anti-overlap repulsion for 4 clients clustered at -60 dBm
const crowded = [0, 1, 2, 3].map(i => ({{
	mac: '10:20:30:40:50:0' + i, type: 'wifi', band_key: '5g', signal_dbm: -60, _id: {{ name: 'Dev' + i }}, _exp: {{ score: 95, label: '极佳', tier: 'ok' }}
}}));
const layCrowd = zcharts.computeRadarLayout(crowded, {{ bandFilter: 'all', activeBands: ['5g'] }});
for (let i = 0; i < layCrowd.nodes.length; i++) {{
	for (let j = i + 1; j < layCrowd.nodes.length; j++) {{
		const dist = Math.hypot(layCrowd.nodes[i].x - layCrowd.nodes[j].x, layCrowd.nodes[i].y - layCrowd.nodes[j].y);
		assert.ok(dist >= 12, 'Nodes collided: dist=' + dist);
	}}
}}

// 2. renderWifiRadar: SVG markers, XSS safety (Review Focus #3), empty state (Review Focus #5)
const radarBox = makeBox();
const xssClients = [
	{{ mac: 'aa:11:22:33:44:55', type: 'wifi', band_key: '5g', band: '5 GHz', ssid: '" onmouseover="evil', signal_dbm: -79, _id: {{ name: '<img src=x onerror=alert(1)>' }}, _exp: {{ score: 50, label: '较弱', tier: 'bad' }} }}
];
const radios = [{{ device: 'radio1', band: '5 GHz', band_key: '5g' }}, {{ device: 'radio0', band: '2.4 GHz', band_key: '2g' }}];
zcharts.renderWifiRadar(radarBox, xssClients, radios, {{ bandFilter: 'all', unit: 'bits' }});
assert.ok(radarBox.innerHTML.includes('<svg'));
assert.ok(radarBox.innerHTML.includes('-55') && radarBox.innerHTML.includes('-70') && radarBox.innerHTML.includes('-85 dBm'));
assert.ok(radarBox.innerHTML.includes('zd-radar-node'));
assert.ok(radarBox.innerHTML.includes('tabindex="0"') && radarBox.innerHTML.includes('role="button"'));
assert.ok(radarBox.innerHTML.includes('stroke-dasharray'));
assert.ok(!radarBox.innerHTML.includes('<img src=x'), 'XSS must be escaped');
assert.ok(!radarBox.innerHTML.includes('" onmouseover="evil'), 'SSID XSS must be escaped');
assert.ok(radarBox.innerHTML.includes('&lt;img'));

const emptyRadar = makeBox();
zcharts.renderWifiRadar(emptyRadar, [], radios, {{ bandFilter: 'all', unit: 'bits' }});
assert.ok(emptyRadar.innerHTML.includes('当前暂无在线无线终端'));

// 3. renderQualityHeatmap: 1-sample (Review Focus #5) & mixed 4-level
const hm1 = makeBox();
zcharts.renderQualityHeatmap(hm1, [{{ ts: 1700000000000, level: 'ok', reason: '主上行链路稳定', rx: 1000, tx: 500, cpuPct: 12 }}], {{ unit: 'bits' }});
assert.ok(hm1.innerHTML.includes('在线率 100%'));
assert.ok(hm1.innerHTML.includes('zd-hm-cell is-ok'));
assert.ok(hm1.innerHTML.includes('正常') && hm1.innerHTML.includes('波动') && hm1.innerHTML.includes('异常') && hm1.innerHTML.includes('断线'));

const hm4 = makeBox();
zcharts.renderQualityHeatmap(hm4, [
	{{ ts: 1700000000000, level: 'ok', reason: '稳定', rx: 0, tx: 0, cpuPct: 10 }},
	{{ ts: 1700000003000, level: 'warn', reason: '波动', rx: 0, tx: 0, cpuPct: 78 }},
	{{ ts: 1700000006000, level: 'bad', reason: '错包', rx: 0, tx: 0, cpuPct: 95 }},
	{{ ts: 1700000009000, level: 'down', reason: '断线', rx: 0, tx: 0, cpuPct: 5 }}
], {{ unit: 'bits' }});
assert.ok(hm4.innerHTML.includes('在线率 75%'));
assert.ok(hm4.innerHTML.includes('is-ok') && hm4.innerHTML.includes('is-warn') && hm4.innerHTML.includes('is-bad') && hm4.innerHTML.includes('is-down'));
assert.ok(hm4.innerHTML.includes('aria-label='));

// 4. renderConntrackInsights: Review Focus #1 (sampling threshold), #3 (XSS), #5 (empty/NaN), idle fallback
const ctDrift = makeBox();
zcharts.renderConntrackInsights(ctDrift, {{ count: 413, max: 16384, sampled: 412, protocols: {{ https: 200, quic: 100, dns: 50, http: 12, other: 50 }} }}, [
	{{ mac: 'aa:00:00:00:00:01', conns: 12, _rateTotal: 0, _rateDown: 0, _rateUp: 0, _id: {{ name: 'IdleLow' }} }},
	{{ mac: 'aa:00:00:00:00:02', conns: 45, _rateTotal: 0, _rateDown: 0, _rateUp: 0, _id: {{ name: '<b>IdleHigh</b>' }} }}
], {{ unit: 'bits' }});
assert.ok(ctDrift.innerHTML.includes('zd-ct-donut'));
assert.ok(!ctDrift.innerHTML.includes('抽样'), 'Low-count drift must not trigger sampling footnote');
assert.ok(ctDrift.innerHTML.includes('按活跃连接'));
assert.ok(!ctDrift.innerHTML.includes('<b>IdleHigh</b>') && ctDrift.innerHTML.includes('&lt;b&gt;IdleHigh&lt;/b&gt;'));
assert.ok(ctDrift.innerHTML.indexOf('IdleHigh') < ctDrift.innerHTML.indexOf('IdleLow'));

const ctSampled = makeBox();
zcharts.renderConntrackInsights(ctSampled, {{ count: 9500, max: 16384, sampled: 8000, protocols: {{ https: 5000, quic: 1500, dns: 500, http: 200, other: 800 }} }}, [
	{{ mac: 'aa:00:00:00:00:01', conns: 100, _rateTotal: 5000, _rateDown: 4000, _rateUp: 1000, _id: {{ name: 'Slow' }} }},
	{{ mac: 'aa:00:00:00:00:02', conns: 5, _rateTotal: 500000, _rateDown: 450000, _rateUp: 50000, _id: {{ name: 'Fast' }} }}
], {{ unit: 'bits' }});
assert.ok(ctSampled.innerHTML.includes('8,000') && ctSampled.innerHTML.includes('抽样'));
assert.ok(ctSampled.innerHTML.includes('按实时速率'));
assert.ok(ctSampled.innerHTML.indexOf('Fast') < ctSampled.innerHTML.indexOf('Slow'));

const ctEmpty = makeBox();
zcharts.renderConntrackInsights(ctEmpty, {{ count: 0, max: 16384, sampled: 0, protocols: {{ https: 0, quic: 0, dns: 0, http: 0, other: 0 }} }}, [], {{ unit: 'bits' }});
assert.ok(ctEmpty.innerHTML.includes('暂无活跃连接'));
assert.ok(!ctEmpty.innerHTML.includes('NaN'));

console.log('BATCH1_CHARTS_OK');
"""
        res = subprocess.run([NODE, "-e", script], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("BATCH1_CHARTS_OK", res.stdout)

    @unittest.skipUnless(NODE, "node runtime required")
    def test_motion_adapter_and_beam_math_in_node(self):
        script = r"""
const fs = require('fs');
const assert = require('assert');
const motionSrc = fs.readFileSync(__MOTION_JS__, 'utf8').replace(/^'require .*';$/gm, '');

function loadMotion(env) {
	env = env || {};
	const baseclass = { extend: (o) => o };
	const fn = new Function(
		'baseclass', 'window', 'document', 'IntersectionObserver', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
		motionSrc
	);
	return fn(
		baseclass,
		env.window,
		env.document,
		env.IntersectionObserver,
		env.MutationObserver,
		env.requestAnimationFrame,
		env.cancelAnimationFrame
	);
}

// 1. Proxy mode delegates directly to window.zwrtMotion when present
{
	let delegated = { profile: 0, observe: 0, tilt: 0 };
	const fakeDoc = { documentElement: { getAttribute: () => null }, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
	const fakeWin = {
		zwrtMotion: {
			getProfile() { delegated.profile++; return { reduced: false, auroraOff: false, ambientOff: false, coarse: false, hidden: false, fps: 60, maxDpr: 2, densityScale: 1, allowTilt: true }; },
			observe(el, cb, opts) { delegated.observe++; return { setPaused() {}, setLowPower() {}, getState() { return { active: true }; }, destroy() {} }; },
			bindTilt(el, opts) { delegated.tilt++; return { setDisabled() {}, reset() {}, destroy() {} }; }
		}
	};
	const m = loadMotion({ window: fakeWin, document: fakeDoc });
	assert.strictEqual(m.getProfile().fps, 60);
	m.observe({}, () => {}, {});
	m.bindTilt({}, {});
	assert.deepStrictEqual(delegated, { profile: 1, observe: 1, tilt: 1 });
}

// 2. Standalone fallback + RF-1 missing IntersectionObserver/MutationObserver/matchMedia
{
	const docListeners = {};
	const rootAttrs = {};
	const fakeDoc = {
		visibilityState: 'visible',
		documentElement: {
			getAttribute(k) { return Object.prototype.hasOwnProperty.call(rootAttrs, k) ? rootAttrs[k] : null; }
		},
		addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
		removeEventListener(ev, fn) { docListeners[ev] = (docListeners[ev] || []).filter((f) => f !== fn); }
	};
	const fakeWin = { devicePixelRatio: 2 };
	const m = loadMotion({ window: fakeWin, document: fakeDoc });
	const p = m.getProfile();
	assert.strictEqual(p.fps, 60);
	assert.strictEqual(p.densityScale, 1);
	assert.strictEqual(p.allowTilt, true);

	const states = [];
	const h = m.observe({}, (st) => states.push(st), { lowPower: false });
	assert.strictEqual(h.getState().inView, true);
	assert.strictEqual(h.getState().active, true);
	h.setPaused(true);
	assert.strictEqual(h.getState().active, false);
	h.setPaused(false);
	h.setLowPower(true);
	assert.strictEqual(h.getState().active, false);
	h.setLowPower(false);
	fakeDoc.visibilityState = 'hidden';
	(docListeners.visibilitychange || []).forEach((fn) => fn());
	assert.strictEqual(h.getState().active, false);
	const beforeDestroy = states.length;
	h.destroy();
	fakeDoc.visibilityState = 'visible';
	(docListeners.visibilitychange || []).forEach((fn) => fn());
	assert.strictEqual(states.length, beforeDestroy);

	// Touch + auroraOff fallback
	rootAttrs['data-aurora-motion'] = 'off';
	const pOff = m.getProfile();
	assert.strictEqual(pOff.auroraOff, true);
	assert.strictEqual(pOff.ambientOff, true);
	assert.strictEqual(pOff.reduced, false);
	assert.strictEqual(pOff.fps, 0);
	assert.strictEqual(pOff.allowTilt, false);
}

// 3. Pure fiber-optic curve math + RF-4 degenerate coincident endpoints
{
	const fakeDoc = { documentElement: { getAttribute: () => null }, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
	const m = loadMotion({ window: {}, document: fakeDoc });

	const hMid = m.smoothCubicPoint(0, 20, 200, 120, 0.5, false);
	assert.ok(Math.abs(hMid.x - 100) < 0.01);
	assert.ok(Math.abs(hMid.y - 70) < 0.01);
	assert.ok(Math.abs(Math.hypot(hMid.nx, hMid.ny) - 1) < 1e-4, 'horizontal normal must be unit length');

	const vMid = m.smoothCubicPoint(40, 0, 140, 200, 0.5, true);
	assert.ok(Math.abs(vMid.x - 90) < 0.01);
	assert.ok(Math.abs(vMid.y - 100) < 0.01);
	assert.ok(Math.abs(Math.hypot(vMid.nx, vMid.ny) - 1) < 1e-4, 'vertical normal must be unit length');

	// Degenerate coincident endpoints must never yield NaN
	const deg = m.smoothCubicPoint(100, 50, 100, 50, 0.5, false);
	assert.strictEqual(deg.x, 100);
	assert.strictEqual(deg.y, 50);
	assert.ok(Number.isFinite(deg.nx) && Number.isFinite(deg.ny));
	assert.ok(Math.abs(Math.hypot(deg.nx, deg.ny) - 1) < 1e-4);

	// beamMetrics in bytes/sec
	const idle = m.beamMetrics(1024, { coarse: false, densityScale: 1 });
	assert.strictEqual(idle.idle, true);
	assert.strictEqual(idle.width, 0);
	assert.strictEqual(idle.count, 0);

	const desk = m.beamMetrics(10 * 1048576, { coarse: false, densityScale: 1 });
	assert.strictEqual(desk.idle, false);
	assert.ok(desk.width >= 8 && desk.width <= 20, 'desktop width in [8, 20]: ' + desk.width);
	assert.ok(desk.count >= 14 && desk.count <= 64, 'desktop count in [14, 64]: ' + desk.count);
	assert.ok(desk.speed >= 48 && desk.speed <= 190, 'speed in [48, 190]: ' + desk.speed);

	const touch = m.beamMetrics(10 * 1048576, { coarse: true, densityScale: 0.4 });
	assert.ok(touch.width >= 6 && touch.width <= 14, 'touch width in [6, 14]: ' + touch.width);
	assert.ok(touch.count < desk.count && touch.count >= 4, 'touch count scaled ~40%');

	const off = m.beamMetrics(10 * 1048576, { coarse: false, densityScale: 0 });
	assert.strictEqual(off.count, 0);

	// stepSmoothRate monotonic & clamped dt <= 0.05
	const s1 = m.stepSmoothRate(0, 1000, 0.016);
	const sBigDt = m.stepSmoothRate(0, 1000, 10.0);
	const sClamped = m.stepSmoothRate(0, 1000, 0.05);
	assert.ok(s1 > 0 && s1 < 1000);
	assert.ok(Math.abs(sBigDt - sClamped) < 1e-6, 'dt must clamp at 0.05s');

	// sineEnvelopeAlpha
	assert.ok(Math.abs(m.sineEnvelopeAlpha(0) - 0.25) < 1e-6);
	assert.ok(Math.abs(m.sineEnvelopeAlpha(0.5) - 1.0) < 1e-6);
	assert.ok(Math.abs(m.sineEnvelopeAlpha(1) - 0.25) < 1e-6);
}

console.log('MOTION_MATH_OK');
""".replace("__MOTION_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/motion.js")))
        res = subprocess.run([NODE, "-e", script], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("MOTION_MATH_OK", res.stdout)

    @unittest.skipUnless(NODE, "node runtime required")
    def test_topology_persistent_dom_spotlight_and_cleanup_in_node(self):
        css = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.css").read_text(encoding="utf-8")
        for tok in (".zd-topo-canvas", ".zd-topo-motion-btn", ".zd-topo-stage.has-spotlight", "--zw-glare-x"):
            self.assertIn(tok, css, f"overview.css missing {tok}")
        self.assertIn('html[data-aurora-motion="off"] .zd-led-pulse', css, "aurora-motion=off must stop LED pulse")
        self.assertIn('html[data-aurora-motion="off"] .zd-cnc-fan-glow', css, "aurora-motion=off must stop CNC fan glow")
        self.assertNotIn("backdrop-filter", re.sub(r"/\*[\s\S]*?\*/", "", css))

        drawer_js = (ROOT / "htdocs/luci-static/resources/zwrt_dash/drawer.js").read_text(encoding="utf-8")
        self.assertIn("zwrt_dash.motion", drawer_js)
        self.assertIn("bindTilt", drawer_js)
        self.assertIn("twinTilt", drawer_js)

        script = r"""
const fs = require('fs');
const assert = require('assert');
const fmtSrc = fs.readFileSync(__FMT_JS__, 'utf8').replace(/^'require .*';$/gm, '');
const motionSrc = fs.readFileSync(__MOTION_JS__, 'utf8').replace(/^'require .*';$/gm, '');
const topoSrc = fs.readFileSync(__TOPO_JS__, 'utf8').replace(/^'require .*';$/gm, '');

const baseclass = { extend: (o) => o };
const zfmt = new Function('baseclass', fmtSrc)(baseclass);

function makeNodeMock(tag, attrs) {
	const classes = new Set();
	const listeners = {};
	const style = {
		transform: '',
		setProperty() {},
		removeProperty() {},
		getPropertyValue() { return ''; }
	};
	const attrMap = Object.assign({}, attrs || {});
	const el = {
		tagName: String(tag || 'DIV').toUpperCase(),
		nodeType: 1,
		_attrs: attrMap,
		_listeners: listeners,
		_children: [],
		_html: '',
		_text: '',
		disabled: false,
		width: 0,
		height: 0,
		style,
		classList: {
			add(...cs) { cs.forEach((c) => c && classes.add(c)); },
			remove(...cs) { cs.forEach((c) => classes.delete(c)); },
			contains(c) { return classes.has(c); },
			toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); }
		},
		getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrMap, k) ? attrMap[k] : null; },
		setAttribute(k, v) { attrMap[k] = String(v); },
		removeAttribute(k) { delete attrMap[k]; },
		getBoundingClientRect() { return el._rect || { left: 0, top: 0, right: 800, bottom: 320, width: 800, height: 320 }; },
		addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
		removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
		contains(target) { return target === el || el._children.some((c) => c === target || (c.contains && c.contains(target))); },
		closest(sel) {
			if (sel === '.zd-node' && classes.has('zd-node')) return el;
			return null;
		},
		get textContent() { return el._text; },
		set textContent(v) { el._text = String(v == null ? '' : v); },
		get innerHTML() { return el._html; },
		set innerHTML(v) { el._html = String(v == null ? '' : v); },
		_fire(ev, payload) { (listeners[ev] || []).slice().forEach((fn) => fn(payload || {})); }
	};
	return el;
}

function makeTopoContainer(noCanvas2d) {
	let rebuildCount = 0;
	let stageEl = null;
	let canvasEl = null;
	let svgEl = null;
	let motionBtnEl = null;
	let cncFrameEl = null;
	let nodeMap = {};
	let canvasDrawCalls = 0;

	const ctx2d = noCanvas2d ? null : {
		setTransform() {},
		clearRect() {},
		save() {},
		restore() {},
		beginPath() {},
		moveTo() {},
		bezierCurveTo() {},
		stroke() {},
		arc() {},
		fill() { canvasDrawCalls++; },
		strokeStyle: '',
		fillStyle: '',
		lineWidth: 1,
		lineCap: 'round',
		globalAlpha: 1
	};

	function parseNodesFromHtml(html) {
		nodeMap = {};
		const re = /data-node-id="([^"]+)"/g;
		let m;
		let idx = 0;
		while ((m = re.exec(html)) !== null) {
			const id = m[1];
			const n = makeNodeMock('BUTTON', { 'data-node-id': id });
			n.classList.add('zd-node');
			const col = id.startsWith('up-') ? 0 : (id === 'center-twin' ? 1 : (id.startsWith('radio-') || id === 'wired-hub' ? 2 : 3));
			n._rect = { left: 20 + col * 260, right: 180 + col * 260, top: 30 + (idx % 3) * 80, bottom: 90 + (idx % 3) * 80, width: 160, height: 60 };
			const fields = {};
			n.querySelector = (sel) => {
				const fm = sel.match(/\[data-field="([^"]+)"\]/);
				if (fm) {
					if (!fields[fm[1]]) fields[fm[1]] = makeNodeMock('DIV');
					return fields[fm[1]];
				}
				if (sel === '.zd-cnc-frame') return cncFrameEl;
				return null;
			};
			n._fields = fields;
			nodeMap[id] = n;
			idx++;
		}
	}

	const container = {
		_html: '',
		get rebuildCount() { return rebuildCount; },
		get canvasDrawCalls() { return canvasDrawCalls; },
		get stage() { return stageEl; },
		get nodeMap() { return nodeMap; },
		get motionBtn() { return motionBtnEl; },
		get innerHTML() { return this._html; },
		set innerHTML(v) {
			rebuildCount++;
			this._html = String(v || '');
			stageEl = makeNodeMock('DIV');
			stageEl.classList.add('zd-topo-stage');
			canvasEl = makeNodeMock('CANVAS');
			canvasEl.getContext = (kind) => (kind === '2d' ? ctx2d : null);
			svgEl = makeNodeMock('SVG');
			motionBtnEl = makeNodeMock('BUTTON');
			motionBtnEl.classList.add('zd-topo-motion-btn');
			cncFrameEl = makeNodeMock('DIV');
			cncFrameEl.classList.add('zd-cnc-frame');
			parseNodesFromHtml(this._html);
			stageEl._children = Object.values(nodeMap);
			stageEl.querySelector = (sel) => {
				if (sel === '.zd-topo-canvas') return canvasEl;
				if (sel === '.zd-topo-wires') return svgEl;
				if (sel === '.zd-topo-motion-btn') return motionBtnEl;
				if (sel === '.zd-cnc-frame') return cncFrameEl;
				const nm = sel.match(/\[data-node-id="([^"]+)"\]/);
				if (nm) return nodeMap[nm[1]] || null;
				return null;
			};
			stageEl.querySelectorAll = (sel) => {
				if (sel === '.zd-node' || sel === '[data-node-id]') return Object.values(nodeMap);
				if (sel === '.is-spot') return Object.values(nodeMap).filter((n) => n.classList.contains('is-spot'));
				return [];
			};
		},
		querySelector(sel) {
			if (sel === '.zd-topo-stage') return stageEl;
			if (stageEl) return stageEl.querySelector(sel);
			return null;
		}
	};
	return container;
}

const storage = {};
let rafMap = new Map();
let rafNext = 1;
let roCount = 0;
let roDisconnects = 0;
const fakeDoc = {
	visibilityState: 'visible',
	documentElement: { getAttribute: () => null },
	addEventListener() {},
	removeEventListener() {}
};
const fakeWin = {
	devicePixelRatio: 2,
	localStorage: {
		getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
		setItem(k, v) { storage[k] = String(v); }
	},
	getComputedStyle() {
		return {
			getPropertyValue(k) {
				if (k === '--zd-dl') return '#0ea5e9';
				if (k === '--zd-accent') return '#2563eb';
				return '#64748b';
			}
		};
	}
};
const ResizeObserverStub = class {
	constructor(cb) { this.cb = cb; roCount++; }
	observe() {}
	disconnect() { roDisconnects++; }
};
const requestAnimationFrameStub = (fn) => { const id = rafNext++; rafMap.set(id, fn); return id; };
const cancelAnimationFrameStub = (id) => { rafMap.delete(id); };

const zmotion = new Function(
	'baseclass', 'window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame',
	motionSrc
)(baseclass, fakeWin, fakeDoc, requestAnimationFrameStub, cancelAnimationFrameStub);

const ztopo = new Function(
	'baseclass', 'zfmt', 'zmotion', 'window', 'document', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
	topoSrc
)(baseclass, zfmt, zmotion, fakeWin, fakeDoc, ResizeObserverStub, requestAnimationFrameStub, cancelAnimationFrameStub);

// 1. computeTopoSpotlight exact online/primary rules
{
	assert.strictEqual(typeof ztopo.computeTopoSpotlight, 'function');
	const conns = [
		{ from: 'up-5g', to: 'center-twin', online: true, primary: true },
		{ from: 'up-wan', to: 'center-twin', online: false, primary: false },
		{ from: 'center-twin', to: 'radio-r0', online: true },
		{ from: 'radio-r0', to: 'ssid-r0-0', online: true },
		{ from: 'center-twin', to: 'wired-hub', online: true },
		{ from: 'wired-hub', to: 'port-lan1', online: false }
	];
	// Downstream SSID highlights online uplink up-5g, excludes offline up-wan & unrelated branches
	const sSsid = ztopo.computeTopoSpotlight('ssid-r0-0', conns);
	assert.strictEqual(sSsid.nodes['ssid-r0-0'], true);
	assert.strictEqual(sSsid.nodes['radio-r0'], true);
	assert.strictEqual(sSsid.nodes['center-twin'], true);
	assert.strictEqual(sSsid.nodes['up-5g'], true);
	assert.ok(!sSsid.nodes['up-wan'], 'offline uplink must stay dimmed');
	assert.ok(!sSsid.nodes['wired-hub']);

	// If both uplinks offline, fallback to primary uplink
	const connsAllOff = conns.map((c) => c.from === 'up-5g' ? Object.assign({}, c, { online: false }) : c);
	const sFallback = ztopo.computeTopoSpotlight('ssid-r0-0', connsAllOff);
	assert.strictEqual(sFallback.nodes['up-5g'], true, 'primary uplink highlighted when all uplinks offline');
	assert.ok(!sFallback.nodes['up-wan']);

	// Hovering up-5g isolates up-5g and highlights online downstream, excludes up-wan & offline port-lan1
	const sUp = ztopo.computeTopoSpotlight('up-5g', conns);
	assert.strictEqual(sUp.nodes['up-5g'], true);
	assert.strictEqual(sUp.nodes['radio-r0'], true);
	assert.strictEqual(sUp.nodes['ssid-r0-0'], true);
	assert.ok(!sUp.nodes['up-wan']);
	assert.ok(!sUp.nodes['port-lan1'], 'offline leaf stays dimmed');

	// Hovering center-twin highlights online links only
	const sCenter = ztopo.computeTopoSpotlight('center-twin', conns);
	assert.strictEqual(sCenter.nodes['up-5g'], true);
	assert.strictEqual(sCenter.nodes['radio-r0'], true);
	assert.ok(!sCenter.nodes['up-wan']);
	assert.ok(!sCenter.nodes['port-lan1']);
}

function makeSampleData(ssidName, rateBytes) {
	return {
		data: {
			capabilities: { modem: true },
			system: { board_name: 'airpi,ap3000m', model: 'AP3000M', lan_ip: '192.168.88.1', uptime: 3600 },
			thermal: { has_fan: true, fan_pct: 40 },
			fm350: { active: true, available: true, operator: 'CMCC', rat: '5G NR', band: 'n78', ipv4: '10.0.0.2', iface: 'eth2' },
			wan: { up: false, iface: 'wan' },
			uplink: { primary: 'fm350' },
			wifi: { radios: [{ device: 'radio0', band: '5 GHz', band_key: '5g', up: true, channel: 36, width_mhz: 160, ifaces: [{ ifname: 'phy0-ap0', ssid: ssidName, up: true }] }] },
			ports: [{ dev: 'lan1', label: 'LAN1', role: 'lan', up: true, speed: 2500 }]
		},
		derived: {
			fmRate: { rx: rateBytes, tx: Math.round(rateBytes * 0.2) },
			wanRate: { rx: 0, tx: 0 },
			radioRate: { radio0: { rx: rateBytes, tx: 1000 } },
			portRate: { lan1: { rx: 0, tx: 0 } },
			clients: [{ type: 'wifi', radio: 'radio0', ifname: 'phy0-ap0', ssid: ssidName, signal_dbm: -58, _id: { name: 'Phone' } }],
			hotZone: { c: 52.4 }
		}
	};
}

// 2. Persistent DOM reuse + XSS safety + smoothRate migration + Pause/Play + destroyTopology
{
	const box = makeTopoContainer(false);
	const s1 = makeSampleData('Home5G', 5 * 1048576);
	ztopo.renderTopology(box, s1.data, s1.derived, { unit: 'bits', compact: false, lowPower: false });
	assert.strictEqual(box.rebuildCount, 1);
	const stage1 = box.stage;
	const ssidNode1 = box.nodeMap['ssid-radio0-0'];
	assert.ok(stage1 && ssidNode1);

	// Step two rAF frames (popping each firing callback like a real browser) so smoothRates advances > 0
	function stepOneRaf(ts) {
		const entry = Array.from(rafMap.entries())[0];
		assert.ok(entry, 'active topology must schedule rAF');
		rafMap.delete(entry[0]);
		entry[1](ts);
	}
	stepOneRaf(100);
	stepOneRaf(130);
	assert.ok(box.canvasDrawCalls > 0, 'Canvas must draw particles when active');

	// Second render with identical structure + malicious SSID must NOT rebuild stage/nodes
	const s2 = makeSampleData('<img src=x onerror=1>', 8 * 1048576);
	ztopo.renderTopology(box, s2.data, s2.derived, { unit: 'bits', compact: false, lowPower: false });
	assert.strictEqual(box.rebuildCount, 1, 'same topoSig must NOT rewrite container.innerHTML');
	assert.strictEqual(box.stage, stage1);
	assert.strictEqual(box.nodeMap['ssid-radio0-0'], ssidNode1);
	assert.strictEqual(ssidNode1._fields['title'].textContent, '<img src=x onerror=1>', 'malicious SSID updated via textContent, never raw HTML');

	// Important #5: rapid unit switch within 300ms MUST force SVG wire label redraw
	const svgBeforeUnit = box.stage.querySelector('.zd-topo-wires').innerHTML;
	assert.ok(svgBeforeUnit.includes('Mbps'), 'initial SVG label in bits/s');
	ztopo.renderTopology(box, s2.data, s2.derived, { unit: 'bytes', compact: false, lowPower: false });
	const svgAfterUnit = box.stage.querySelector('.zd-topo-wires').innerHTML;
	assert.ok(svgAfterUnit.includes('MB/s'), 'unit switch within 300ms must immediately update SVG wire labels to MB/s');

	// Important #3: mid-hover uplink failover (same topoSig) MUST re-sync DOM .is-spot classes
	const sFailA = makeSampleData('Home5G', 4 * 1048576);
	sFailA.data.wan = { up: false, ipv4: '192.168.1.2', iface: 'wan' };
	const boxFail = makeTopoContainer(false);
	ztopo.renderTopology(boxFail, sFailA.data, sFailA.derived, { unit: 'bits', compact: false, lowPower: false });
	boxFail.stage._fire('pointerover', { target: boxFail.nodeMap['ssid-radio0-0'] });
	assert.strictEqual(boxFail.nodeMap['up-5g'].classList.contains('is-spot'), true);
	assert.strictEqual(boxFail.nodeMap['up-wan'].classList.contains('is-spot'), false);
	// Now 5G drops and WAN comes online (same topoSig!)
	const sFailB = makeSampleData('Home5G', 0);
	sFailB.data.fm350.active = false;
	sFailB.data.wan = { up: true, ipv4: '192.168.1.2', iface: 'wan' };
	sFailB.derived.wanRate = { rx: 2 * 1048576, tx: 100000 };
	ztopo.renderTopology(boxFail, sFailB.data, sFailB.derived, { unit: 'bits', compact: false, lowPower: false });
	assert.strictEqual(boxFail.rebuildCount, 1, 'failover keeps same topoSig');
	assert.strictEqual(boxFail.nodeMap['up-5g'].classList.contains('is-spot'), false, 'dropped 5G uplink must lose .is-spot');
	assert.strictEqual(boxFail.nodeMap['up-wan'].classList.contains('is-spot'), true, 'active WAN uplink must gain .is-spot');

	// Important #6 (part B): moving pointer onto empty whitespace inside stage clears spotlight
	boxFail.stage._fire('pointerover', { target: boxFail.stage });
	assert.strictEqual(boxFail.stage.classList.contains('has-spotlight'), false, 'pointerover on empty stage gap must clear spotlight');
	ztopo.destroyTopology(boxFail);

	// Pause/Play button toggles localStorage & lowPower disables button
	box.motionBtn._fire('click', {});
	assert.strictEqual(storage['zw-dash-topo-paused'], '1');
	box.motionBtn._fire('click', {});
	assert.strictEqual(storage['zw-dash-topo-paused'], '0');

	ztopo.renderTopology(box, s2.data, s2.derived, { unit: 'bits', compact: false, lowPower: true });
	assert.strictEqual(box.motionBtn.disabled, true, 'lowPower must disable motion toggle');
	assert.strictEqual(box.motionBtn.getAttribute('aria-pressed'), 'true');

	// Changing compact flag changes topoSig, rebuilds cleanly, and migrates smoothRates
	ztopo.renderTopology(box, s2.data, s2.derived, { unit: 'bits', compact: true, lowPower: false });
	assert.strictEqual(box.rebuildCount, 2);
	assert.ok(box._zdTopoState && box._zdTopoState.smoothRates['up-5g->center-twin'] > 0, 'smoothRates must migrate across topoSig rebuild');

	// destroyTopology cleans up rAF, RO, motion handle, tilt
	const roBefore = roDisconnects;
	ztopo.destroyTopology(box);
	assert.strictEqual(rafMap.size, 0, 'destroyTopology must cancel active rAF');
	assert.ok(roDisconnects > roBefore, 'destroyTopology must disconnect ResizeObserver');
	assert.strictEqual(box._zdTopoState, null);
}

// 3. RF-1: null 2D Canvas context must NOT throw
{
	const boxNo2d = makeTopoContainer(true);
	const s1 = makeSampleData('Home5G', 4 * 1048576);
	assert.doesNotThrow(() => ztopo.renderTopology(boxNo2d, s1.data, s1.derived, { unit: 'bits', compact: false, lowPower: false }));
	assert.doesNotThrow(() => ztopo.destroyTopology(boxNo2d));
}

console.log('TOPO_CANVAS_OK');
"""
        script = (
            script.replace("__FMT_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/fmt.js")))
            .replace("__MOTION_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/motion.js")))
            .replace("__TOPO_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/topology.js")))
        )
        res = subprocess.run([NODE, "-e", script], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("TOPO_CANVAS_OK", res.stdout)

    @unittest.skipUnless(NODE, "node runtime required")
    def test_charts_imperative_svg_damping_and_radar_labels_in_node(self):
        css = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.css").read_text(encoding="utf-8")
        for tok in (".zd-radar-svg.has-spotlight", ".zd-radar-lbl"):
            self.assertIn(tok, css, f"overview.css missing {tok}")
        self.assertNotIn("backdrop-filter", re.sub(r"/\*[\s\S]*?\*/", "", css))

        script = r"""
const fs = require('fs');
const assert = require('assert');
const fmtSrc = fs.readFileSync(__FMT_JS__, 'utf8').replace(/^'require .*';$/gm, '');
const chartsSrc = fs.readFileSync(__CHARTS_JS__, 'utf8').replace(/^'require .*';$/gm, '');
const baseclass = { extend: (o) => o };
const zfmt = new Function('baseclass', fmtSrc)(baseclass);
const zcharts = new Function('baseclass', 'zfmt', chartsSrc)(baseclass, zfmt);

// 1. niceCeiling 2.5 step & dampCeiling hysteresis
assert.strictEqual(typeof zcharts.dampCeiling, 'function');
assert.strictEqual(typeof zcharts.layoutRadarLabels, 'function');
assert.strictEqual(typeof zcharts.destroyCharts, 'function');

assert.strictEqual(zcharts.niceCeiling(2.0 * 1e6 / 8, 'bits'), 2.5 * 1e6 / 8, '2.0 Mbps * 1.18 = 2.36 Mbps should snap to 2.5 Mbps');
assert.strictEqual(zcharts.niceCeiling(2.6 * 1e6 / 8, 'bits'), 5.0 * 1e6 / 8, '2.6 Mbps * 1.18 = 3.07 Mbps should snap to 5 Mbps');

assert.strictEqual(zcharts.dampCeiling(1000, 5000), 5000, 'spike rise must be immediate');
assert.strictEqual(zcharts.dampCeiling(5000, 1000), 4000, 'decay must blend 25% toward target');
assert.strictEqual(zcharts.dampCeiling(1030, 1000), 1000, 'within 4% snaps directly to target');
assert.strictEqual(zcharts.dampCeiling(0, 2500), 2500);

// 2. layoutRadarLabels RF-4 (18 clustered clients + 2 weak) & RF-5 (XSS)
{
	const clients = [];
	for (let i = 0; i < 16; i++) {
		clients.push({
			type: 'wifi',
			mac: 'aa:bb:cc:dd:00:' + String(i).padStart(2, '0'),
			band_key: '5g',
			band: '5 GHz',
			signal_dbm: -62,
			_rateTotal: (i + 1) * 50000,
			_id: { name: i === 0 ? '<script>alert(1)</script>' : ('ClusterDev-' + i) }
		});
	}
	clients.push({
		type: 'wifi', mac: 'aa:bb:cc:dd:ff:01', band_key: '2g', band: '2.4 GHz',
		signal_dbm: -80, _rateTotal: 1000, _id: { name: 'WeakCornerA' }
	});
	clients.push({
		type: 'wifi', mac: 'aa:bb:cc:dd:ff:02', band_key: '5g', band: '5 GHz',
		signal_dbm: -82, _rateTotal: 2000, _id: { name: 'WeakCornerB' }
	});
	const lay = zcharts.computeRadarLayout(clients, { bandFilter: 'all', activeBands: ['5g', '2g'] });
	const labels = zcharts.layoutRadarLabels(lay.nodes, { maxLabels: 8 });
	assert.ok(labels.length >= 2 && labels.length <= 8, 'placed label count in [2, 8], got ' + labels.length);
	const placedMacs = labels.map((l) => l.mac);
	assert.ok(placedMacs.includes('aa:bb:cc:dd:ff:01') || placedMacs.includes('aa:bb:cc:dd:ff:02'), 'weak clients prioritized');

	// Verify strict bounds, AP circle exclusion, zero pairwise AABB overlap, AND zero overlap with client node dots (Important #4)
	for (let i = 0; i < labels.length; i++) {
		const b = labels[i].box;
		assert.ok(b.x1 >= 3.9 && b.x2 <= 316.1 && b.y1 >= 5.9 && b.y2 <= 254.1, 'label out of bounds: ' + JSON.stringify(b));
		const cx = Math.max(b.x1, Math.min(160, b.x2));
		const cy = Math.max(b.y1, Math.min(130, b.y2));
		assert.ok(Math.hypot(cx - 160, cy - 130) >= 23.5, 'label overlaps center AP zone: ' + JSON.stringify(b));
		for (let nIdx = 0; nIdx < lay.nodes.length; nIdx++) {
			const nd = lay.nodes[nIdx];
			const nx = Math.max(b.x1, Math.min(nd.x, b.x2));
			const ny = Math.max(b.y1, Math.min(nd.y, b.y2));
			assert.ok(Math.hypot(nx - nd.x, ny - nd.y) >= 6.4, 'label overlaps client dot ' + nd.mac + ': ' + JSON.stringify(b));
		}
		for (let j = i + 1; j < labels.length; j++) {
			const o = labels[j].box;
			const overlap = !(b.x2 <= o.x1 || o.x2 <= b.x1 || b.y2 <= o.y1 || o.y2 <= b.y1);
			assert.strictEqual(overlap, false, 'pairwise label overlap: ' + JSON.stringify([b, o]));
		}
	}
}

// 3. Imperative SVG renderThroughputLanes (DOM identity + live hover preservation + area<->bar switch)
function makeMiniEl(tag, attrs) {
	const classes = new Set();
	const listeners = {};
	const attrMap = Object.assign({}, attrs || {});
	const el = {
		tagName: String(tag || 'DIV').toUpperCase(),
		style: { display: '', left: '', top: '' },
		_attrs: attrMap,
		_listeners: listeners,
		_html: '',
		_text: '',
		_setAttrCalls: 0,
		classList: {
			add(...cs) { cs.forEach((c) => c && classes.add(c)); },
			remove(...cs) { cs.forEach((c) => classes.delete(c)); },
			contains(c) { return classes.has(c); },
			toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); }
		},
		getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrMap, k) ? attrMap[k] : null; },
		setAttribute(k, v) { attrMap[k] = String(v); el._setAttrCalls++; },
		getBoundingClientRect() { return { left: 0, top: 0, width: 460, height: 76 }; },
		addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
		removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
		_fire(ev, payload) { (listeners[ev] || []).slice().forEach((fn) => fn.call(el, payload || {})); },
		get textContent() { return el._text; },
		set textContent(v) { el._text = String(v == null ? '' : v); },
		get innerHTML() { return el._html; },
		set innerHTML(v) { el._html = String(v == null ? '' : v); }
	};
	return el;
}

{
	let rebuilds = 0;
	let wrapEl = null;
	let tipEl = null;
	let axisEls = [];
	let laneObjs = [];

	const lanesHost = {
		_html: '',
		get innerHTML() { return this._html; },
		set innerHTML(v) {
			rebuilds++;
			this._html = String(v || '');
			wrapEl = makeMiniEl('DIV');
			tipEl = makeMiniEl('DIV');
			axisEls = [makeMiniEl('SPAN'), makeMiniEl('SPAN'), makeMiniEl('SPAN'), makeMiniEl('SPAN')];
			laneObjs = [];
			const laneMatches = this._html.match(/data-lane-idx="\d+"/g) || [];
			for (let i = 0; i < laneMatches.length; i++) {
				const lane = makeMiniEl('DIV', { 'data-lane-idx': String(i) });
				const plot = makeMiniEl('DIV');
				const svg = makeMiniEl('SVG');
				const rxArea = makeMiniEl('PATH', { 'data-role': 'rx-area' });
				const txArea = makeMiniEl('PATH', { 'data-role': 'tx-area' });
				const rxLine = makeMiniEl('PATH', { 'data-role': 'rx-line' });
				const txLine = makeMiniEl('PATH', { 'data-role': 'tx-line' });
				const rxDot = makeMiniEl('CIRCLE', { 'data-role': 'rx-dot' });
				const txDot = makeMiniEl('CIRCLE', { 'data-role': 'tx-dot' });
				const barsLayer = makeMiniEl('G', { 'data-role': 'bars-layer' });
				const xLine = makeMiniEl('LINE');
				const xDl = makeMiniEl('CIRCLE');
				const xUl = makeMiniEl('CIRCLE');
				const curRx = makeMiniEl('STRONG');
				const curTx = makeMiniEl('SPAN');
				const peak = makeMiniEl('DIV');
				const ceil = makeMiniEl('SPAN');
				plot.querySelector = (sel) => {
					if (sel === '.zd-lane-svg') return svg;
					if (sel === '.zd-lane-ceil') return ceil;
					if (sel === '[data-role="rx-area"]') return rxArea;
					if (sel === '[data-role="tx-area"]') return txArea;
					if (sel === '[data-role="rx-line"]') return rxLine;
					if (sel === '[data-role="tx-line"]') return txLine;
					if (sel === '[data-role="rx-dot"]') return rxDot;
					if (sel === '[data-role="tx-dot"]') return txDot;
					if (sel === '[data-role="bars-layer"]') return barsLayer;
					if (sel === '.zd-xhair-line') return xLine;
					if (sel === '.zd-xhair-dl') return xDl;
					if (sel === '.zd-xhair-ul') return xUl;
					return null;
				};
				lane.querySelector = (sel) => {
					if (sel === '.zd-lane-plot') return plot;
					if (sel === '[data-role="cur-rx"]') return curRx;
					if (sel === '[data-role="cur-tx"]') return curTx;
					if (sel === '[data-role="peak"]') return peak;
					return plot.querySelector(sel);
				};
				laneObjs.push({ lane, plot, svg, rxLine, curRx, ceil });
			}
		},
		querySelector(sel) {
			if (sel === '.zd-lanes-wrap') return wrapEl;
			if (sel === '.zd-chart-tip') return tipEl;
			return null;
		},
		querySelectorAll(sel) {
			if (sel === '.zd-lane') return laneObjs.map((x) => x.lane);
			if (sel === '.zd-lane-plot') return laneObjs.map((x) => x.plot);
			if (sel === '.zd-lane-axis > span') return axisEls;
			return [];
		}
	};

	const lanes1 = [{ title: 'WAN (eth1)', curRx: 200000, curTx: 50000, peakRx: 200000, peakTx: 50000, rx: [100000, 150000, 200000], tx: [20000, 30000, 50000] }];
	const ts1 = [1700000000000, 1700000003000, 1700000006000];
	zcharts.renderThroughputLanes(lanesHost, lanes1, ts1, { unit: 'bits', chartStyle: 'area' });
	assert.strictEqual(rebuilds, 1);
	const svg1 = laneObjs[0].svg;
	const rxLine1 = laneObjs[0].rxLine;

	// Activate hover crosshair at ratio ~0.5
	laneObjs[0].plot._fire('mousemove', { clientX: 230, clientY: 30 });
	assert.strictEqual(tipEl.style.display, 'block');
	const tipBefore = tipEl.innerHTML;

	// Second tick with higher rate: MUST update imperatively (no innerHTML rebuild) AND refresh active hover tip
	const lanes2 = [{ title: 'WAN (eth1)', curRx: 900000, curTx: 120000, peakRx: 900000, peakTx: 120000, rx: [150000, 600000, 900000], tx: [30000, 80000, 120000] }];
	const ts2 = [1700000003000, 1700000006000, 1700000009000];
	zcharts.renderThroughputLanes(lanesHost, lanes2, ts2, { unit: 'bits', chartStyle: 'area' });
	assert.strictEqual(rebuilds, 1, 'same sig must NOT rebuild lanes innerHTML');
	assert.strictEqual(laneObjs[0].svg, svg1);
	assert.strictEqual(laneObjs[0].rxLine, rxLine1);
	assert.ok(rxLine1.getAttribute('d') && rxLine1.getAttribute('d').startsWith('M'), 'rx-line d updated via setAttribute');
	assert.strictEqual(tipEl.style.display, 'block', 'hover crosshair preserved across 3s tick');
	assert.notStrictEqual(tipEl.innerHTML, tipBefore, 'hover tooltip refreshed with live data');

	// Switching chartStyle area -> bar rebuilds cleanly & clears stale hover
	zcharts.renderThroughputLanes(lanesHost, lanes2, ts2, { unit: 'bits', chartStyle: 'bar' });
	assert.strictEqual(rebuilds, 2);
	assert.strictEqual(lanesHost._zdLanesState.hoverRatio, null);

	zcharts.destroyCharts(lanesHost, null);
	assert.strictEqual(lanesHost._zdLanesState, null);
}

// 4. Radar zero-redraw spotlight + incremental 3s update (Important #1) + disconnecting hovered MAC (RF-3) + XSS escaping (RF-5)
{
	let radarRebuilds = 0;
	let svgEl = null;
	let hudEl = null;
	let labelsLayerEl = null;
	let countHintEl = null;
	let footStrongEl = null;
	let footGoodEl = null;
	let footWeakEl = null;
	let nodeEls = [];
	let lblEls = [];
	const radarHost = {
		_html: '',
		get innerHTML() { return this._html; },
		set innerHTML(v) {
			radarRebuilds++;
			this._html = String(v || '');
			svgEl = makeMiniEl('SVG');
			hudEl = makeMiniEl('DIV');
			labelsLayerEl = makeMiniEl('G');
			countHintEl = makeMiniEl('SPAN');
			footStrongEl = makeMiniEl('STRONG');
			footGoodEl = makeMiniEl('STRONG');
			footWeakEl = makeMiniEl('STRONG');
			nodeEls = [];
			lblEls = [];
			const nodeRe = /class="zd-radar-node[^"]*"[^>]*data-idx="(\d+)"[^>]*data-mac="([^"]+)"/g;
			let m;
			while ((m = nodeRe.exec(this._html)) !== null) {
				const nd = makeMiniEl('G', { 'data-idx': m[1], 'data-mac': m[2] });
				const dot = makeMiniEl('CIRCLE');
				const hit = makeMiniEl('CIRCLE');
				const halo = makeMiniEl('CIRCLE');
				const warnRing = makeMiniEl('CIRCLE');
				nd.querySelector = (sel) => {
					if (sel === '.zd-radar-dot') return dot;
					if (sel === '.zd-radar-hit') return hit;
					if (sel === '.zd-radar-halo') return halo;
					if (sel === '.zd-radar-warn-ring') return warnRing;
					return null;
				};
				nodeEls.push(nd);
			}
			function parseLabels(htmlStr) {
				lblEls = [];
				const lblRe = /class="zd-radar-lbl[^"]*"[^>]*data-mac="([^"]+)"/g;
				let lm;
				while ((lm = lblRe.exec(htmlStr)) !== null) {
					lblEls.push(makeMiniEl('G', { 'data-mac': lm[1] }));
				}
			}
			parseLabels(this._html);
			Object.defineProperty(labelsLayerEl, 'innerHTML', {
				get() { return this._html; },
				set(val) { this._html = String(val || ''); parseLabels(this._html); }
			});
			svgEl.querySelector = (sel) => {
				if (sel === '[data-role="radar-labels"]') return labelsLayerEl;
				return null;
			};
			svgEl.querySelectorAll = (sel) => {
				if (sel === '.zd-radar-node') return nodeEls;
				if (sel === '.zd-radar-lbl') return lblEls;
				if (sel === '.is-spot') return nodeEls.concat(lblEls).filter((e) => e.classList.contains('is-spot'));
				return [];
			};
		},
		querySelector(sel) {
			if (sel === '.zd-radar-svg') return svgEl;
			if (sel === '[data-zd="radar-hud"]') return hudEl;
			if (sel === '[data-role="radar-labels"]') return labelsLayerEl;
			if (sel === '[data-role="radar-count"]') return countHintEl;
			if (sel === '[data-role="rf-strong"]') return footStrongEl;
			if (sel === '[data-role="rf-good"]') return footGoodEl;
			if (sel === '[data-role="rf-weak"]') return footWeakEl;
			return null;
		},
		querySelectorAll(sel) {
			if (sel === '.zd-radar-pill') return [];
			if (sel === '.zd-radar-node') return nodeEls;
			if (sel === '.zd-radar-lbl') return lblEls;
			return [];
		}
	};

	const radios = [{ band_key: '5g' }];
	const c1 = [
		{ type: 'wifi', mac: 'aa:bb:cc:dd:ee:01', band_key: '5g', band: '5 GHz', signal_dbm: -56, _rateTotal: 500000, _id: { name: '<b>Phone</b>' } },
		{ type: 'wifi', mac: 'aa:bb:cc:dd:ee:02', band_key: '5g', band: '5 GHz', signal_dbm: -78, _rateTotal: 10000, _id: { name: 'Tablet' } }
	];
	zcharts.renderWifiRadar(radarHost, c1, radios, { unit: 'bits', lowPower: false });
	assert.strictEqual(radarRebuilds, 1);
	const svgBeforePoll = svgEl;
	const node0BeforePoll = nodeEls[0];
	assert.ok(!radarHost.innerHTML.includes('<b>Phone</b>') && radarHost.innerHTML.includes('&lt;b&gt;Phone&lt;/b&gt;'), 'radar label XSS must be escaped');
	assert.ok(lblEls.length >= 1, 'radar must render AABB-placed labels');

	// Hover first node -> spotlight toggles without rebuilding SVG
	nodeEls[0]._fire('mouseenter', {});
	assert.strictEqual(radarHost._zdRadarHoverMac, 'aa:bb:cc:dd:ee:01');
	assert.strictEqual(svgEl.classList.contains('has-spotlight'), true);
	assert.strictEqual(nodeEls[0].classList.contains('is-spot'), true);
	assert.strictEqual(nodeEls[1].classList.contains('is-spot'), false);

	// Important #1: Re-render with SAME MAC set while hovering -> MUST NOT rebuild container.innerHTML (keeps DOM/focus/halo phase intact!)
	const c1Updated = [
		{ type: 'wifi', mac: 'aa:bb:cc:dd:ee:01', band_key: '5g', band: '5 GHz', signal_dbm: -52, _rateTotal: 800000, _id: { name: '<b>Phone</b>' } },
		{ type: 'wifi', mac: 'aa:bb:cc:dd:ee:02', band_key: '5g', band: '5 GHz', signal_dbm: -78, _rateTotal: 10000, _id: { name: 'Tablet' } }
	];
	zcharts.renderWifiRadar(radarHost, c1Updated, radios, { unit: 'bits', lowPower: false });
	assert.strictEqual(radarRebuilds, 1, 'same MAC set on 3s poll must NOT rewrite radar container.innerHTML');
	assert.strictEqual(svgEl, svgBeforePoll);
	assert.strictEqual(nodeEls[0], node0BeforePoll, 'focused/hovered node element identity preserved across 3s poll');
	assert.strictEqual(svgEl.classList.contains('has-spotlight'), true);
	assert.ok(hudEl.innerHTML.includes('-52 dBm'), 'HUD updated live while hovering');

	// Re-render after hovered MAC disconnects -> spotlight cleared cleanly, default HUD restored
	const cDisconnected = [ c1Updated[1] ];
	zcharts.renderWifiRadar(radarHost, cDisconnected, radios, { unit: 'bits', lowPower: false });
	assert.strictEqual(radarHost._zdRadarHoverMac, null);
	assert.strictEqual(svgEl.classList.contains('has-spotlight'), false);
	assert.ok(hudEl.textContent.includes('悬停或聚焦'));

	zcharts.destroyCharts(null, radarHost);
	assert.strictEqual(radarHost._zdRadarHoverMac, null);
}

console.log('CHARTS_V29_OK');
"""
        script = (
            script.replace("__FMT_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/fmt.js")))
            .replace("__CHARTS_JS__", json.dumps(str(ROOT / "htdocs/luci-static/resources/zwrt_dash/charts.js")))
        )
        res = subprocess.run([NODE, "-e", script], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("CHARTS_V29_OK", res.stdout)

    def test_ledsched_cross_midnight_and_manual_override(self):
        with tempfile.TemporaryDirectory() as tmp:
            sr = Path(tmp)
            led_dir = sr / "sys/class/leds/blue:sys"
            led_dir.mkdir(parents=True)
            (led_dir / "trigger").write_text("none [default-on] timer\n", encoding="utf-8")
            (led_dir / "brightness").write_text("1\n", encoding="utf-8")
            (led_dir / "max_brightness").write_text("1\n", encoding="utf-8")
            (sr / "etc/config").mkdir(parents=True)
            cfg = sr / "etc/config/zwrt_dash"
            cfg.write_text(
                "config ledsched 'led'\n\toption enabled '1'\n\toption start_time '23:00'\n\toption end_time '07:00'\n\toption manual_override ''\n",
                encoding="utf-8",
            )
            env = dict(os.environ, ZWRT_DASH_SYSROOT=str(sr))
            script = str(ROOT / "root/usr/bin/zwrt-ledsched")

            # Inside cross-midnight window (01:30) -> LEDs turn off and snapshot saved
            res = subprocess.run(["sh", script, "apply", "01:30"], env=env, capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertEqual((led_dir / "brightness").read_text(encoding="utf-8").strip(), "0")
            self.assertEqual((led_dir / "trigger").read_text(encoding="utf-8").strip(), "none")
            self.assertTrue((sr / "tmp/zwrt-ledsched-snap").is_file())

            # Outside window (08:15) -> LEDs restored cleanly from snapshot
            res2 = subprocess.run(["sh", script, "apply", "08:15"], env=env, capture_output=True, text=True)
            self.assertEqual(res2.returncode, 0, res2.stderr)
            self.assertEqual((led_dir / "brightness").read_text(encoding="utf-8").strip(), "1")
            self.assertEqual((led_dir / "trigger").read_text(encoding="utf-8").strip(), "default-on")

            # Manual override 'on' beats blackout window
            cfg.write_text(
                "config ledsched 'led'\n\toption enabled '1'\n\toption start_time '23:00'\n\toption end_time '07:00'\n\toption manual_override 'on'\n",
                encoding="utf-8",
            )
            res3 = subprocess.run(["sh", script, "apply", "02:00"], env=env, capture_output=True, text=True)
            self.assertEqual(res3.returncode, 0, res3.stderr)
            self.assertEqual((led_dir / "brightness").read_text(encoding="utf-8").strip(), "1")

            # sync-cron installs cron entry when enabled=1
            res4 = subprocess.run(["sh", script, "sync-cron"], env=env, capture_output=True, text=True)
            self.assertEqual(res4.returncode, 0, res4.stderr)
            cron_p = sr / "etc/crontabs/root"
            self.assertIn("zwrt-ledsched tick", cron_p.read_text(encoding="utf-8"))

            # RF-5: sync-cron must NOT touch /etc/crontabs/root inode/mtime when unchanged (Flash protection)
            st_before = cron_p.stat()
            res5 = subprocess.run(["sh", script, "sync-cron"], env=env, capture_output=True, text=True)
            self.assertEqual(res5.returncode, 0, res5.stderr)
            st_after = cron_p.stat()
            self.assertEqual(st_before.st_ino, st_after.st_ino, "sync-cron must not rewrite unchanged crontab")

            # RF-5: apply_restore invokes /etc/init.d/led restart to recover netdev LEDs
            led_init = sr / "etc/init.d/led"
            led_init.parent.mkdir(parents=True, exist_ok=True)
            led_log = sr / "tmp/led_init.log"
            led_init.write_text(f'#!/bin/sh\necho "$*" >> "{led_log}"\n', encoding="utf-8")
            led_init.chmod(0o755)
            cfg.write_text(
                "config ledsched 'led'\n\toption enabled '1'\n\toption start_time '23:00'\n\toption end_time '07:00'\n\toption manual_override ''\n",
                encoding="utf-8",
            )
            subprocess.run(["sh", script, "apply", "01:30"], env=env, check=True)
            # Second dark tick while already dark should skip redundant sysfs writes
            (led_dir / "brightness").write_text("99\n", encoding="utf-8")
            subprocess.run(["sh", script, "apply", "01:35"], env=env, check=True)
            self.assertEqual((led_dir / "brightness").read_text(encoding="utf-8").strip(), "99", "already-dark tick should skip redundant sysfs writes")
            # Morning restore must call /etc/init.d/led restart
            subprocess.run(["sh", script, "apply", "08:00"], env=env, check=True)
            self.assertTrue(led_log.is_file(), "apply_restore must invoke /etc/init.d/led restart")
            self.assertIn("restart", led_log.read_text(encoding="utf-8"))

            # Final-review Imp #12: manual_override='on' when already lit must NOT spam /etc/init.d/led restart on every tick
            led_log.write_text("", encoding="utf-8")
            cfg.write_text(
                "config ledsched 'led'\n\toption enabled '1'\n\toption start_time '23:00'\n\toption end_time '07:00'\n\toption manual_override 'on'\n",
                encoding="utf-8",
            )
            subprocess.run(["sh", script, "apply", "02:00"], env=env, check=True)
            subprocess.run(["sh", script, "apply", "02:01"], env=env, check=True)
            self.assertEqual(led_log.read_text(encoding="utf-8").strip(), "", "already-lit manual_override='on' must not spam /etc/init.d/led restart")

    @unittest.skipUnless(UCODE, "ucode runtime required")
    def test_ucode_rpcd_multi_device_and_v2_endpoints(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mock_lib = root / "lib"
            mock_lib.mkdir()
            (mock_lib / "uci.uc").write_text(
                """'use strict';
let store = {
	zwrt_dash: {
		ui: { '.type': 'prefs', unit: 'bits', compact_topo: '0', low_power: '0', chart_style: 'area' },
		a_aabbccddee01: { '.type': 'alias', mac: 'aa:bb:cc:dd:ee:01', name: '主力 MacBook', icon: 'laptop', ignore_signal_warn: '0' }
	},
	turboacc: {
		config: { fastpath: 'flow_offloading', fastpath_fo_hw: '1' }
	},
	wireless: {
		radio0: { '.type': 'wifi-device', band: '2g', channel: '6', htmode: 'HE20', txpower: '20' },
		radio1: { '.type': 'wifi-device', band: '5g', channel: '36', htmode: 'HE80', txpower: '23' },
		default_radio1: { '.type': 'wifi-iface', device: 'radio1', mode: 'ap', ssid: 'ZWRT-5G', encryption: 'sae-mixed', key: 'SuperSecretKey', hidden: '0', disabled: '0' }
	},
	network: {
		lan: { ipaddr: '192.168.10.1' },
		fm350: { device: 'eth2' }
	},
	zwrt_wizard: {
		main: { '.type': 'wizard', completed: '0', role: 'main' }
	},
	firewall: {
		fwd_wan: { '.type': 'forwarding', src: 'lan', dest: 'wan' },
		fwd_vpn: { '.type': 'forwarding', src: 'lan', dest: 'vpn' }
	}
};
export function cursor() {
	return {
		get: function(pkg, sec, opt) {
			return store[pkg] && store[pkg][sec] ? store[pkg][sec][opt] : null;
		},
		set: function(pkg, sec, opt, val) {
			if (!store[pkg]) store[pkg] = {};
			if (val == null) {
				if (!store[pkg][sec]) store[pkg][sec] = {};
				store[pkg][sec]['.type'] = opt;
			} else {
				if (!store[pkg][sec]) store[pkg][sec] = {};
				store[pkg][sec][opt] = val;
			}
		},
		delete: function(pkg, sec) {
			if (store[pkg]) delete store[pkg][sec];
		},
		commit: function(pkg) { return true; },
		foreach: function(pkg, stype, cb) {
			if (!store[pkg]) return;
			for (let k in keys(store[pkg])) {
				let s = store[pkg][k];
				if (s['.type'] == stype) {
					let copy = { '.name': k };
					for (let fk in keys(s))
						copy[fk] = s[fk];
					cb(copy);
				}
			}
		}
	};
};
""",
                encoding="utf-8",
            )

            def make_sysroot(name, *, board, model, tag_file, tag_val, ports, has_modem, has_fan, with_wifi_mock=False):
                sr = root / name
                files = {
                    "tmp/sysinfo/board_name": board + "\n",
                    "tmp/sysinfo/model": model + "\n",
                    "proc/sys/kernel/hostname": "ZWRT-Test\n",
                    "proc/uptime": "12345.67 9999.00\n",
                    "proc/loadavg": "0.12 0.08 0.04 1/90 42\n",
                    "proc/stat": "cpu  100 10 50 800 20 0 0 0 0 0\ncpu0 50 5 25 400 10 0 0 0 0 0\ncpu1 50 5 25 400 10 0 0 0 0 0\n",
                    "proc/meminfo": "MemTotal: 512000 kB\nMemFree: 200000 kB\nMemAvailable: 340000 kB\nBuffers: 18000 kB\nCached: 92000 kB\n",
                    "proc/net/route": "Iface\tDestination\tGateway\n" + (ports[-1] if has_modem else ports[0]) + "\t00000000\t0100A8C0\n",
                    "proc/sys/net/ipv4/tcp_congestion_control": "bbr\n",
                    "tmp/dhcp.leases": "1799999999 aa:bb:cc:dd:ee:01 192.168.10.50 MacBook *\n1799999999 00:11:32:aa:bb:cc 192.168.10.60 Synology-NAS *\n",
                    "proc/net/arp": "IP address HW type Flags HW address Mask Device\n192.168.10.50 0x1 0x2 aa:bb:cc:dd:ee:01 * br-lan\n192.168.10.60 0x1 0x2 00:11:32:aa:bb:cc * br-lan\n192.168.10.99 0x1 0x2 12:22:33:44:55:66 * br-lan\n10.0.0.1 0x1 0x2 de:ad:be:ef:00:01 * eth1\n100.64.0.1 0x1 0x2 de:ad:be:ef:00:02 * eth2\n",
                    "tmp/zwrt-dash-mock/ip6_neigh.txt": "fd00::50 dev br-lan lladdr aa:bb:cc:dd:ee:01 REACHABLE\nfe80::1 dev br-lan lladdr aa:bb:cc:dd:ee:01 STALE\n",
                    "tmp/zwrt-dash-mock/wan6_status.json": json.dumps({
                        "up": True,
                        "proto": "dhcpv6",
                        "ipv6-address": [{"address": "240e:1234::1", "mask": 64}],
                        "ipv6-prefix": [{"address": "240e:1234:5600::", "mask": 56}],
                        "dns-server": ["2400:3200::1"],
                    }),
                    "tmp/zwrt-ota-check.json": json.dumps({"update": True, "latest": "v2026.12.28"}) + "\n",
                    "tmp/zwrt-fan/state.json": json.dumps({"pid": 1, "ts": 2147483640, "actual_duty": 180, "rpm": 2100, "mode_effective": "override"}) + "\n",
                    "proc/sys/net/netfilter/nf_conntrack_count": "128\n",
                    "proc/sys/net/netfilter/nf_conntrack_max": "16384\n",
                    "proc/net/nf_conntrack": (
                        "ipv4 2 tcp 6 432000 ESTABLISHED src=192.168.10.50 dst=1.1.1.1 sport=51234 dport=443 src=1.1.1.1 dst=10.0.0.1 sport=443 dport=51234\n"
                        "ipv6 10 udp 17 179 src=fd00::50 dst=2606:4700::1 sport=52000 dport=443 src=2606:4700::1 dst=fd00::50 sport=443 dport=52000\n"
                        "ipv4 2 udp 17 30 src=192.168.10.50 dst=223.5.5.5 sport=53000 dport=53 src=223.5.5.5 dst=10.0.0.1 sport=53 dport=53000\n"
                        "ipv4 2 tcp 6 120 ESTABLISHED src=192.168.10.60 dst=8.8.8.8 sport=41234 dport=853 src=8.8.8.8 dst=10.0.0.1 sport=853 dport=41234\n"
                        "ipv4 2 tcp 6 120 ESTABLISHED src=192.168.10.60 dst=93.184.216.34 sport=41235 dport=80 src=93.184.216.34 dst=10.0.0.1 sport=80 dport=41235\n"
                        "ipv4 2 tcp 6 120 ESTABLISHED src=192.168.10.60 dst=1.2.3.4 sport=41236 dport=22\n"
                        "ipv4 2 icmp 1 29 src=192.168.10.50 dst=1.1.1.1 type=8 code=0 id=1234\n"
                    ),
                    "sys/class/thermal/thermal_zone0/temp": "46500\n",
                    "sys/class/thermal/thermal_zone0/type": "cpu_thermal\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-ota.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-turboacc.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-wizard.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-behav.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-files.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-pbr.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-ai.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-store.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-fix.json": "{}\n",
                    "tmp/zwrt-store-hotlist-cache.json": json.dumps({"ts": 1700000000, "data": {"updates_count": 3}}) + "\n",
                    "tmp/zwrt-fix-cache.json": json.dumps({"pending_count": 2, "critical_count": 1, "checked_at": 1700000000}) + "\n",
                    "etc/config/zwrt_dash": "config prefs 'ui'\n\toption unit 'bits'\n",
                    tag_file.lstrip("/"): tag_val + "\n",
                }
                for p in ports:
                    files[f"sys/class/net/{p}/carrier"] = "1\n"
                    files[f"sys/class/net/{p}/speed"] = "2500\n"
                    files[f"sys/class/net/{p}/operstate"] = "up\n"
                    files[f"sys/class/net/{p}/duplex"] = "full\n"
                    files[f"sys/class/net/{p}/statistics/rx_bytes"] = "1048576\n"
                    files[f"sys/class/net/{p}/statistics/tx_bytes"] = "2097152\n"
                    files[f"sys/class/net/{p}/statistics/rx_errors"] = "0\n"
                    files[f"sys/class/net/{p}/statistics/tx_errors"] = "0\n"
                    files[f"sys/class/net/{p}/statistics/rx_dropped"] = "0\n"
                    files[f"sys/class/net/{p}/statistics/tx_dropped"] = "0\n"
                if with_wifi_mock:
                    files["sys/class/net/phy1-ap0/statistics/rx_bytes"] = "500000\n"
                    files["sys/class/net/phy1-ap0/statistics/tx_bytes"] = "4500000\n"
                    files["tmp/zwrt-dash-mock/wireless_status.json"] = json.dumps({
                        "radio1": {
                            "up": True,
                            "disabled": False,
                            "config": {"band": "5g", "channel": "36", "htmode": "HE80", "txpower": 23},
                            "interfaces": [{"ifname": "phy1-ap0", "config": {"ssid": "ZWRT-5G", "encryption": "sae-mixed", "network": ["lan"]}}],
                        }
                    })
                    files["tmp/zwrt-dash-mock/iw_info.txt"] = (
                        "Interface phy1-ap0\n"
                        "\tssid ZWRT-5G\n"
                        "\tchannel 36 (5180 MHz), width: 80 MHz\n"
                        "\ttxpower 23.00 dBm\n"
                        "\tnoise: -96 dBm\n"
                    )
                    files["tmp/zwrt-dash-mock/iw_stations.txt"] = (
                        "Station aa:bb:cc:dd:ee:01 (on phy1-ap0)\n"
                        "\tinactive time:\t150 ms\n"
                        "\trx bytes:\t123456\n"
                        "\ttx bytes:\t987654\n"
                        "\ttx packets:\t1000\n"
                        "\ttx retries:\t12\n"
                        "\ttx failed:\t1\n"
                        "\tsignal:\t-52 dBm\n"
                        "\ttx bitrate:\t1201.0 MBit/s 80MHz HE-MCS 11 HE-NSS 2\n"
                        "\trx bitrate:\t864.7 MBit/s 80MHz HE-MCS 9 HE-NSS 2\n"
                        "\tWMM/WME:\tyes\n"
                        "\tconnected time:\t4200 seconds\n"
                    )
                    files["tmp/zwrt-dash-mock/bridge_fdb.txt"] = (
                        "00:11:32:aa:bb:cc dev eth0 master br-lan\n"
                        "aa:bb:cc:dd:ee:01 dev phy1-ap0 master br-lan\n"
                    )
                    files["tmp/zwrt-dash-mock/fm350.json"] = json.dumps({
                        "status": {
                            "pdp": {"active": True, "ipv4": "10.88.12.34", "apn": "ctnet"},
                            "signal": {"operator_name": "中国电信", "rat": "5G NR SA", "band": "N78", "bandwidth": "100MHz", "rsrp": -84, "sinr": 20, "rsrq": -10, "overall": 92, "overall_grade": "优秀"},
                            "temperature": {"modem": 45.8},
                        }
                    })
                for rel, content in files.items():
                    fp = sr / rel
                    fp.parent.mkdir(parents=True, exist_ok=True)
                    fp.write_text(content, encoding="utf-8")
                if has_modem:
                    mbin = sr / "usr/sbin/fm350d"
                    mbin.parent.mkdir(parents=True, exist_ok=True)
                    mbin.write_text("#!/bin/sh\n", encoding="utf-8")
                    mbin.chmod(0o755)
                if has_fan:
                    fbin = sr / "usr/bin/zwrt-fanctl"
                    fbin.parent.mkdir(parents=True, exist_ok=True)
                    fbin.write_text("#!/bin/sh\n", encoding="utf-8")
                    fbin.chmod(0o755)
                return sr

            sr_ap = make_sysroot(
                "sr-ap",
                board="airpi,ap3000m",
                model="Airpi AP3000M",
                tag_file="/etc/ap3000m-build.tag",
                tag_val="AP3000M-immortalwrt-master-26.12.07",
                ports=["eth0", "eth1", "eth2"],
                has_modem=True,
                has_fan=True,
                with_wifi_mock=True,
            )
            sr_x86 = make_sysroot(
                "sr-x86",
                board="generic,x86-64",
                model="ZWRT N100 x86",
                tag_file="/etc/zwrt-build.tag",
                tag_val="X86-immortalwrt-24.10-26.12.07",
                ports=["eth0", "eth1", "eth2", "eth3"],
                has_modem=False,
                has_fan=False,
            )

            harness = root / "run.uc"
            harness.write_text(
                f"""'use strict';
let fn = loadfile('{ROOT / "root/usr/share/rpcd/ucode/zwrt-dash.uc"}', {{ raw_mode: true }});
let mod = fn();
if (!mod || !mod['luci.zwrt_dash'] || !mod['luci.ap3000m_dash'])
	die('missing ubus object');
let out = mod['luci.zwrt_dash'].summary.call();
let bad = mod['luci.zwrt_dash'].set_alias.call({{ args: {{ mac: 'invalid', name: 'x', icon: 'auto', ignore_signal_warn: false }} }});
let good = mod['luci.zwrt_dash'].set_alias.call({{ args: {{ mac: '00:11:32:aa:bb:cc', name: '客厅 NAS', icon: 'nas', ignore_signal_warn: false }} }});
let pref = mod['luci.zwrt_dash'].save_prefs.call({{ args: {{ unit: 'bytes', compact_topo: true, low_power: false, chart_style: 'bar' }} }});
let probe = mod['luci.zwrt_dash'].net_probe.call();
let wolBad = mod['luci.zwrt_dash'].wol.call({{ args: {{ mac: 'bad-mac', iface: 'br-lan' }} }});
let wolOk = mod['luci.zwrt_dash'].wol.call({{ args: {{ mac: '00:11:32:aa:bb:cc', iface: 'br-lan' }} }});
let ipChk = mod['luci.zwrt_dash'].ip_check.call();
let blkBad = mod['luci.zwrt_dash'].block_client.call({{ args: {{ mac: 'bad', block: true }} }});
let blkOn = mod['luci.zwrt_dash'].block_client.call({{ args: {{ mac: '00:11:32:aa:bb:cc', block: true }} }});
let afterBlk = mod['luci.zwrt_dash'].summary.call();
let blkOff = mod['luci.zwrt_dash'].block_client.call({{ args: {{ mac: '00:11:32:aa:bb:cc', block: false }} }});
let wGet = mod['luci.zwrt_dash'].wifi_quick_get.call();
let wSet = mod['luci.zwrt_dash'].wifi_quick_set.call({{ args: {{ section: 'default_radio1', ssid: 'ZWRT-5G-Pro', key: '', hidden: true, disabled: false }} }});
let lSt = mod['luci.zwrt_dash'].led_status.call();
let lSet = mod['luci.zwrt_dash'].led_set.call({{ args: {{ enabled: true, start_time: '23:30', end_time: '06:30', manual_override: '' }} }});
let upAct = mod['luci.zwrt_dash'].uplink_action.call({{ args: {{ action: 'fm350_redial' }} }});
print(sprintf('%J\\n', {{ summary: out, bad, good, pref, probe, wolBad, wolOk, ipChk, blkBad, blkOn, afterBlk, blkOff, wGet, wSet, lSt, lSet, upAct }}));
""",
                encoding="utf-8",
            )

            args = [UCODE, "-L", str(mock_lib)]
            if UCODE_LIB:
                args += ["-L", UCODE_LIB]
            args.append(str(harness))

            # AP3000M full v2 telemetry check
            res_ap = subprocess.run(args, capture_output=True, text=True, env=dict(os.environ, ZWRT_DASH_SYSROOT=str(sr_ap)))
            self.assertEqual(res_ap.returncode, 0, res_ap.stderr + res_ap.stdout)
            bundle = json.loads(res_ap.stdout)
            data = bundle["summary"]
            self.assertEqual(data["version"], "2.8.0")
            self.assertEqual(data["ota"]["latest"], "v2026.12.28")
            self.assertTrue(data["ota"]["firmware_update"])
            self.assertEqual(data["wizard"], {"installed": True, "completed": False, "role": "main"})
            self.assertTrue(data["wan6"]["up"])
            self.assertEqual(data["wan6"]["ip6"], "240e:1234::1/64")
            self.assertEqual(data["wan6"]["prefix"], "240e:1234:5600::/56")
            self.assertEqual(data["thermal"]["fan_mode"], "override")
            self.assertEqual(data["thermal"]["fan_mode_cn"], "临时覆写")
            self.assertEqual(data["thermal"]["fan_pwm"], 180)
            self.assertEqual(data["thermal"]["fan_rpm"], 2100)
            self.assertTrue(data["capabilities"]["wizard"])
            self.assertTrue(data["capabilities"]["behav"])
            self.assertTrue(data["capabilities"]["files"])
            self.assertTrue(data["capabilities"]["pbr"])
            self.assertTrue(data["capabilities"]["ai"])
            self.assertTrue(data["capabilities"]["store"])
            self.assertTrue(data["capabilities"]["fix"])
            self.assertEqual(data["store"]["hot_updates"], 3)
            self.assertEqual(data["fix"]["pending_count"], 2)
            self.assertEqual(data["fix"]["critical_count"], 1)
            self.assertTrue(bundle["wGet"]["ok"])
            self.assertNotIn("key", bundle["wGet"]["ifaces"][0], "wifi_quick_get must NEVER return plaintext key")
            self.assertTrue(bundle["wGet"]["ifaces"][0]["has_key"])
            self.assertTrue(bundle["wSet"]["ok"])
            self.assertEqual(bundle["wSet"]["ssid"], "ZWRT-5G-Pro")
            self.assertFalse(bundle["wSet"]["key_updated"])
            self.assertTrue(bundle["lSt"]["ok"])
            self.assertTrue(bundle["lSet"]["ok"])
            self.assertTrue(bundle["upAct"]["ok"])
            self.assertIn("ota", data)
            self.assertIsInstance(data["ota"], dict)
            self.assertEqual(data["conntrack"]["count"], 128)
            self.assertEqual(data["conntrack"]["max"], 16384)
            self.assertEqual(data["conntrack"]["sampled"], 7)
            self.assertEqual(
                data["conntrack"]["protocols"],
                {"https": 1, "quic": 1, "dns": 2, "http": 1, "other": 2},
            )
            self.assertEqual(data["system"]["board_name"], "airpi,ap3000m")
            self.assertEqual(data["system"]["cpu"]["cores"], 2)
            self.assertEqual(data["uplink"]["primary"], "fm350")
            self.assertEqual(data["fm350"]["operator"], "中国电信")
            self.assertEqual([p["dev"] for p in data["ports"]], ["eth0", "eth1"])
            self.assertEqual(data["wifi"]["stations"], 1)
            by_radio = {r["device"]: r for r in data["wifi"]["radios"]}
            self.assertEqual(by_radio["radio1"]["noise_dbm"], -96)
            self.assertEqual(by_radio["radio1"]["freq_mhz"], 5180)
            self.assertEqual(by_radio["radio1"]["width_mhz"], 80)
            by_mac = {c["mac"]: c for c in data["clients"]}
            self.assertEqual(by_mac["aa:bb:cc:dd:ee:01"]["type"], "wifi")
            self.assertEqual(by_mac["aa:bb:cc:dd:ee:01"]["alias"], "主力 MacBook")
            self.assertEqual(by_mac["aa:bb:cc:dd:ee:01"]["generation"], "Wi-Fi 6")
            self.assertEqual(by_mac["00:11:32:aa:bb:cc"]["type"], "wired")
            self.assertEqual(by_mac["00:11:32:aa:bb:cc"]["port"], "eth0")
            # aa:bb:cc:dd:ee:01 has 3 IPv4 conntrack flows + 1 IPv6 (fd00::50) flow = 4!
            self.assertEqual(by_mac["aa:bb:cc:dd:ee:01"]["conns"], 4)
            self.assertIn("fd00::50", by_mac["aa:bb:cc:dd:ee:01"]["ipv6"])
            # Static ARP-only unicast host 192.168.10.99 must be included; upstream WAN (eth1) & FM350 (eth2) ARP entries must be excluded
            self.assertIn("12:22:33:44:55:66", by_mac)
            self.assertEqual(by_mac["12:22:33:44:55:66"]["ip"], "192.168.10.99")
            self.assertNotIn("de:ad:be:ef:00:01", by_mac, "WAN gateway on eth1 must not appear as LAN client")
            self.assertNotIn("de:ad:be:ef:00:02", by_mac, "FM350 gateway on eth2 must not appear as LAN client")
            self.assertEqual(by_mac["00:11:32:aa:bb:cc"]["conns"], 3)
            self.assertFalse(by_mac["00:11:32:aa:bb:cc"]["blocked"])
            self.assertTrue(bundle["ipChk"]["ok"])
            self.assertTrue(bundle["ipChk"]["split_active"])
            self.assertFalse(bundle["blkBad"]["ok"])
            self.assertTrue(bundle["blkOn"]["ok"])
            self.assertTrue(bundle["blkOn"]["blocked"])
            self.assertIn("wan", bundle["blkOn"].get("zones", []))
            self.assertIn("vpn", bundle["blkOn"].get("zones", []))
            after_by_mac = {c["mac"]: c for c in bundle["afterBlk"]["clients"]}
            self.assertTrue(after_by_mac["00:11:32:aa:bb:cc"]["blocked"])
            self.assertTrue(bundle["blkOff"]["ok"])
            self.assertFalse(bundle["blkOff"]["blocked"])
            self.assertFalse(bundle["bad"]["ok"])
            self.assertTrue(bundle["good"]["ok"])
            self.assertEqual(bundle["pref"]["prefs"]["unit"], "bytes")
            self.assertTrue(bundle["probe"]["ok"])
            self.assertEqual(len(bundle["probe"]["targets"]), 3)
            self.assertFalse(bundle["wolBad"]["ok"])
            self.assertTrue(bundle["wolOk"]["ok"])
            self.assertEqual(bundle["wolOk"]["method"], "mock")

            # Generic x86_64 check
            res_x86 = subprocess.run(args, capture_output=True, text=True, env=dict(os.environ, ZWRT_DASH_SYSROOT=str(sr_x86)))
            self.assertEqual(res_x86.returncode, 0, res_x86.stderr + res_x86.stdout)
            d_x86 = json.loads(res_x86.stdout)["summary"]
            self.assertEqual(d_x86["system"]["board_name"], "generic,x86-64")
            self.assertFalse(d_x86["capabilities"]["modem"])
            self.assertEqual(d_x86["uplink"]["primary"], "wan")
            self.assertEqual([p["dev"] for p in d_x86["ports"]], ["eth0", "eth1", "eth2", "eth3"])


if __name__ == "__main__":
    unittest.main()
