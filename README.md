# luci-app-zwrt-dash

ZWRT 全架构通用硬件状态仪表盘（LuCI 原生 `ucode` + 零外部前端依赖，原生适配 `luci-theme-zwrt` 与 `luci-theme-aurora`）。

## 核心特性

- **多机型自适应能力探测**：
  - 自动识别蜂窝 5G 模组（`fm350d`）并展示 RSRP / SINR / RSRQ / 频段 / USB3 状态；无蜂窝模组机型自动切换为 **WAN 广域网上行** 视图（IPv4、默认网关、协议）。
  - 自动探测物理以太网口（`airpi,ap3000m` 专属标注 2.5G LAN / 1G WAN；其余 ARM / DSA / `x86_64` 机型自动枚举物理口与实时协商速率）。
  - 多源热区与风扇遥测：支持 `zwrt-fancontrol`（含旧版 `airpi-fanctl` 及通用 `hwmon` PWM 回退），自动识别 SoC / Wi-Fi / 以太网 PHY / NVMe 温度。
- **双模式硬件数字孪生**：
  - 在 `airpi,ap3000m` 上呈现 CNC 实拍数字孪生 + 实时 LED 光晕与风道动效。
  - 在其它 ZWRT 机型上自动切换通用矢量硬件孪生（按设备是否有风扇、Wi-Fi、5G 动态调整天线与转子）。
- **ZWRT 生态联动**：自动识别已安装的 `luci-app-zwrt-turboacc`、`luci-app-zwrt-fancontrol`、`luci-app-zwrt-ota`、`Open-Box`、`OpenClash` 与 `FM350`，生成顶部快捷跳转与底部状态栏。
- **平滑迁移**：安装/升级时通过 `/etc/uci-defaults/95-zwrt-dash` 自动清理旧版 `luci-app-ap3000m-dash` 残留，同时保留 `luci.ap3000m_dash` ubus 兼容别名。

## 许可证

MIT License
