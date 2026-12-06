"""Automated regression tests for standalone AA9skillz-BN/luci-app-zwrt-dash."""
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
UCODE = os.environ.get("UCODE_TEST_BIN") or shutil.which("ucode")
UCODE_LIB = os.environ.get("UCODE_LIB_DIR")


class ZwrtDashTests(unittest.TestCase):
    def test_package_layout_makefile_menu_acl_and_assets(self):
        makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
        self.assertIn("PKG_NAME:=luci-app-zwrt-dash", makefile)
        self.assertIn("CONFLICTS:=luci-app-ap3000m-dash", makefile)
        self.assertIn("PKGARCH:=all", makefile)
        for token in (
            "overview.js",
            "overview.css",
            "ap3000m-model.png",
            "luci-app-zwrt-dash.json",
            "zwrt-dash.uc",
            "95-zwrt-dash",
        ):
            self.assertIn(token, makefile)

        png = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/ap3000m-model.png").read_bytes()
        self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))

        css = (ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.css").read_text(encoding="utf-8")
        clean_css = re.sub(r"/\*[\s\S]*?\*/", "", css)
        self.assertEqual(clean_css.count("{"), clean_css.count("}"))
        self.assertIn(':root[data-theme="dark"] .dt-page', css)

        menu = json.loads((ROOT / "root/usr/share/luci/menu.d/luci-app-zwrt-dash.json").read_text(encoding="utf-8"))
        self.assertEqual(menu["admin/status/dashboard"]["order"], 0)
        self.assertEqual(menu["admin/status/dashboard"]["action"]["path"], "zwrt-dash/overview")
        self.assertEqual(menu["admin/status/dashboard"]["depends"]["acl"], ["luci-app-zwrt-dash"])

        acl = json.loads((ROOT / "root/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json").read_text(encoding="utf-8"))
        ubus_read = acl["luci-app-zwrt-dash"]["read"]["ubus"]
        self.assertIn("summary", ubus_read["luci.zwrt_dash"])
        self.assertIn("summary", ubus_read["luci.ap3000m_dash"])

        sh = subprocess.run(["sh", "-n", str(ROOT / "root/etc/uci-defaults/95-zwrt-dash")], capture_output=True, text=True)
        self.assertEqual(sh.returncode, 0, sh.stderr)

    def test_frontend_js_syntax_and_contracts(self):
        js_path = ROOT / "htdocs/luci-static/resources/view/zwrt-dash/overview.js"
        js = js_path.read_text(encoding="utf-8")
        self.assertIn("object: 'luci.zwrt_dash'", js)
        self.assertIn("view/zwrt-dash/overview.css", js)
        self.assertIn("view/zwrt-dash/ap3000m-model.png", js)
        self.assertIn("caps.turboacc_path", js)
        self.assertIn("caps.fan_path", js)
        self.assertIn("caps.ota_path", js)
        if NODE:
            res = subprocess.run([NODE, "--check", str(js_path)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)

    @unittest.skipUnless(UCODE, "ucode runtime required")
    def test_ucode_rpcd_multi_device_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mock_lib = root / "lib"
            mock_lib.mkdir()
            (mock_lib / "uci.uc").write_text(
                """'use strict';
export function cursor() {
	return {
		get: function(pkg, sec, opt) {
			if (pkg == 'turboacc' && opt == 'fastpath') return 'flow_offloading';
			if (pkg == 'turboacc' && opt == 'fastpath_fo_hw') return '0';
			if (pkg == 'wireless' && opt == 'band') return '5g';
			return null;
		},
		foreach: function(pkg, stype, cb) {
			if (pkg == 'wireless' && stype == 'wifi-iface')
				cb({ ssid: 'ZWRT-5G', device: 'radio1', disabled: '0', encryption: 'sae-mixed' });
		}
	};
};
""",
                encoding="utf-8",
            )

            # Build two sysroots: (1) AirPi AP3000M, (2) Generic x86_64 router without 5G/fan
            def make_sysroot(name, *, board, model, tag_file, tag_val, ports, has_modem, has_fan):
                sr = root / name
                files = {
                    "tmp/sysinfo/board_name": board + "\n",
                    "tmp/sysinfo/model": model + "\n",
                    "proc/sys/kernel/hostname": "ZWRT-Test\n",
                    "proc/uptime": "12345.67 9999.00\n",
                    "proc/loadavg": "0.12 0.08 0.04 1/90 42\n",
                    "proc/stat": "cpu  100 10 50 800 20 0 0 0 0 0\n",
                    "proc/meminfo": "MemTotal: 1024000 kB\nMemAvailable: 700000 kB\n",
                    "proc/net/route": "Iface\tDestination\tGateway\n" + ports[0] + "\t00000000\t0100A8C0\n",
                    "proc/sys/net/ipv4/tcp_congestion_control": "bbr\n",
                    "tmp/dhcp.leases": "1799999999 aa:bb:cc:dd:ee:ff 192.168.10.50 MacBook *\n",
                    "sys/class/thermal/thermal_zone0/temp": "46500\n",
                    "sys/class/thermal/thermal_zone0/type": "cpu_thermal\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-ota.json": "{}\n",
                    "usr/share/luci/menu.d/luci-app-zwrt-turboacc.json": "{}\n",
                    tag_file.lstrip("/"): tag_val + "\n",
                }
                for p in ports:
                    files[f"sys/class/net/{p}/carrier"] = "1\n"
                    files[f"sys/class/net/{p}/speed"] = "2500\n"
                    files[f"sys/class/net/{p}/operstate"] = "up\n"
                    files[f"sys/class/net/{p}/statistics/rx_bytes"] = "1048576\n"
                    files[f"sys/class/net/{p}/statistics/tx_bytes"] = "524288\n"
                    files[f"sys/class/net/{p}/statistics/rx_errors"] = "0\n"
                    files[f"sys/class/net/{p}/statistics/tx_errors"] = "0\n"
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
print(sprintf('%J\\n', out));
""",
                encoding="utf-8",
            )

            args = [UCODE, "-L", str(mock_lib)]
            if UCODE_LIB:
                args += ["-L", UCODE_LIB]
            args.append(str(harness))

            for sr, exp_board, exp_modem, exp_ports in (
                (sr_ap, "airpi,ap3000m", True, ["eth0", "eth1"]),
                (sr_x86, "generic,x86-64", False, ["eth0", "eth1", "eth2", "eth3"]),
            ):
                env = dict(os.environ, ZWRT_DASH_SYSROOT=str(sr))
                res = subprocess.run(args, capture_output=True, text=True, env=env)
                self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
                data = json.loads(res.stdout)
                self.assertEqual(data["system"]["board_name"], exp_board)
                self.assertEqual(data["capabilities"]["modem"], exp_modem)
                self.assertEqual([p["dev"] for p in data["ports"]], exp_ports)
                self.assertEqual(data["capabilities"]["turboacc_path"], "admin/network/zwrt-turboacc")
                self.assertEqual(data["capabilities"]["ota_path"], "admin/system/zwrt-ota")
                self.assertEqual(data["clients_count"], 1)


if __name__ == "__main__":
    unittest.main()
