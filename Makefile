# SPDX-License-Identifier: MIT
# luci-app-zwrt-dash —— ZWRT 多机型通用硬件状态仪表盘
#
# 全架构自包含包（PKGARCH:=all，不依赖 luci.mk），原生适配 ZWRT / Aurora 主题：
# 自动探测 5G 蜂窝模组（FM350-GL）、多源温度与智能风扇（zwrt-fancontrol）、
# 物理网口链路、无线电与终端、TurboACC 加速状态与实时双栈流量示波器；
# 在 AirPi AP3000M 上展示实拍 CNC 数字孪生，在其它机型上自动切换通用硬件孪生视图。

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-zwrt-dash
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_LICENSE:=MIT
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=AA9skillz-BN

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=ZWRT 硬件状态仪表盘
  DEPENDS:=+luci-base +rpcd-mod-ucode
  CONFLICTS:=luci-app-ap3000m-dash
  PKGARCH:=all
endef

define Package/$(PKG_NAME)/description
  ZWRT 全架构通用硬件状态仪表盘：按设备硬件能力自动呈现 5G 蜂窝射频或 WAN 广域网上行、
  物理网口链路、多源温度与风扇占空比、实时流量示波器、系统资源环形表与活跃终端；
  为 AirPi AP3000M 内置 CNC 实拍数字孪生，其它机型自动渲染通用矢量硬件孪生，
  并深度联动 ZWRT 主题、OTA、风扇温控与 TurboACC 生态。
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/conffiles
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/zwrt-dash
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/overview.js \
		$(1)/www/luci-static/resources/view/zwrt-dash/overview.js
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/overview.css \
		$(1)/www/luci-static/resources/view/zwrt-dash/overview.css
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/zwrt-dash/ap3000m-model.png \
		$(1)/www/luci-static/resources/view/zwrt-dash/ap3000m-model.png

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./root/usr/share/luci/menu.d/luci-app-zwrt-dash.json \
		$(1)/usr/share/luci/menu.d/luci-app-zwrt-dash.json

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./root/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json \
		$(1)/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json

	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode
	$(INSTALL_DATA) ./root/usr/share/rpcd/ucode/zwrt-dash.uc \
		$(1)/usr/share/rpcd/ucode/zwrt-dash.uc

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

$(eval $(call BuildPackage,$(PKG_NAME)))
