# SPDX-License-Identifier: MIT
# luci-app-zwrt-dash —— ZWRT 多机型交互式网络拓扑与硬件状态仪表盘 v2.0
#
# 全架构自包含包（PKGARCH:=all，不依赖 luci.mk），原生适配 ZWRT / Aurora 明暗双主题：
# 顶部健康体检条 + 6 枚微图诊断卡、交互式实时网络拓扑 × AP3000M CNC 实拍数字孪生、
# 5 分钟多泳道吞吐示波器、Wi-Fi 频谱占用射频卡、5G NR 深度遥测、
# 客户端体验评分/OUI 厂商识别与右侧滑出式 Inspector 详情抽屉（支持 UCI 别名持久化）。

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-zwrt-dash
PKG_VERSION:=2.9.0
PKG_RELEASE:=1

PKG_LICENSE:=MIT
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=AA9skillz-BN

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=ZWRT 硬件状态与网络拓扑仪表盘
  DEPENDS:=+luci-base +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus
  CONFLICTS:=luci-app-ap3000m-dash
  PKGARCH:=all
endef

define Package/$(PKG_NAME)/description
  ZWRT 全架构通用硬件状态与实时网络拓扑仪表盘 v2.0：
  内置健康诊断条与 6 枚微图卡、5G/WAN 双上行实时流光拓扑、AirPi AP3000M CNC 实拍数字孪生
  （通用机型自动切换矢量硬件孪生）、5 分钟多泳道吞吐图表、Wi-Fi 频谱占用射频卡、
  全能终端洞察表（iw station + 网桥 FDB + 轻量 OUI + 体验评分）及右侧滑出式 Inspector 详情抽屉。
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/conffiles
/etc/config/zwrt_dash
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/zwrt-dash
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/overview.js \
		$(1)/www/luci-static/resources/view/zwrt-dash/overview.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/overview.css \
		$(1)/www/luci-static/resources/view/zwrt-dash/overview.css
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/ap3000m-model.png \
		$(1)/www/luci-static/resources/view/zwrt-dash/ap3000m-model.png

	$(INSTALL_DIR) $(1)/www/luci-static/resources/zwrt_dash
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/fmt.js \
		$(1)/www/luci-static/resources/zwrt_dash/fmt.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/motion.js \
		$(1)/www/luci-static/resources/zwrt_dash/motion.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/model.js \
		$(1)/www/luci-static/resources/zwrt_dash/model.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/charts.js \
		$(1)/www/luci-static/resources/zwrt_dash/charts.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/topology.js \
		$(1)/www/luci-static/resources/zwrt_dash/topology.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/clients.js \
		$(1)/www/luci-static/resources/zwrt_dash/clients.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/zwrt_dash/drawer.js \
		$(1)/www/luci-static/resources/zwrt_dash/drawer.js

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./root/usr/share/luci/menu.d/luci-app-zwrt-dash.json \
		$(1)/usr/share/luci/menu.d/luci-app-zwrt-dash.json

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./root/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json \
		$(1)/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json

	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(INSTALL_DATA) ./root/usr/share/rpcd/ucode/zwrt-dash.uc \
		$(1)/usr/share/rpcd/ucode/zwrt-dash.uc

	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./root/etc/config/zwrt_dash \
		$(1)/etc/config/zwrt_dash

	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(INSTALL_DATA) ./root/lib/upgrade/keep.d/luci-app-zwrt-dash \
		$(1)/lib/upgrade/keep.d/luci-app-zwrt-dash

	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./root/usr/bin/zwrt-ledsched \
		$(1)/usr/bin/zwrt-ledsched

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./root/etc/init.d/zwrt-ledsched \
		$(1)/etc/init.d/zwrt-ledsched

	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) ./root/etc/uci-defaults/95-zwrt-dash \
		$(1)/etc/uci-defaults/95-zwrt-dash
endef

define Package/$(PKG_NAME)/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
if [ -x /etc/uci-defaults/95-zwrt-dash ]; then
	/etc/uci-defaults/95-zwrt-dash >/dev/null 2>&1 || true
fi
exit 0
endef

define Package/$(PKG_NAME)/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
if [ -f /etc/crontabs/root ] && grep -q '# zwrt-ledsched' /etc/crontabs/root 2>/dev/null; then
	grep -v '# zwrt-ledsched' /etc/crontabs/root > /tmp/zwrt-dash-cron.tmp 2>/dev/null || : > /tmp/zwrt-dash-cron.tmp
	if ! cmp -s /tmp/zwrt-dash-cron.tmp /etc/crontabs/root 2>/dev/null; then
		mv -f /tmp/zwrt-dash-cron.tmp /etc/crontabs/root
		[ -x /etc/init.d/cron ] && /etc/init.d/cron reload >/dev/null 2>&1 || true
	else
		rm -f /tmp/zwrt-dash-cron.tmp
	fi
fi
[ -x /etc/init.d/led ] && /etc/init.d/led restart >/dev/null 2>&1 || true
exit 0
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
