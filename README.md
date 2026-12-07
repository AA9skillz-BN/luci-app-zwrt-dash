# luci-app-zwrt-dash

ZWRT 全架构通用交互式网络拓扑与硬件状态仪表盘（`v2.0.0`，MIT 许可，100% 原创实现）。

## v2.0.0 核心特性

1. **顶部 Hero 健康体检条 + 6 枚微图诊断卡**
   - 自动诊断主上行链路、处理器负载、内存分布、多温区散热与风扇、无线终端信号与 Overlay 存储，异常计数同步写入浏览器标签标题。
   - 底部内嵌实时面积微图与分段占比条，弱信号/高负载自动高亮提示并支持点击直达排查。
2. **中枢实时网络拓扑 × 硬件数字孪生（方案 A）**
   - 微点阵电路底纹 + 随真实吞吐变速流动的贝塞尔数据光点连线，支持**标准拓扑 / 紧凑拓扑**切换。
   - **左接多上行**：蜂窝机型同时呈现 5G NR（运营商/频段/RSRP/USB 速率）与 WAN 网关，非蜂窝机型自动聚焦 WAN。
   - **中置硬件孪生**：AirPi AP3000M 内置实拍 CNC 数字孪生与 LED/风扇微光叠加，其它 ZWRT 机型自动呈现等轴测矢量硬件孪生。
   - **右扇出接入层**：Wi-Fi 射频 → SSID（带每终端信号强弱彩点阵列）与有线物理口（口速、挂载设备数、实时速率、错包异常高亮）。
3. **5 分钟多泳道同步吞吐示波器 + Wi-Fi 频谱射频卡**
   - 同步堆叠主上行与各射频/物理口近 5 分钟曲线（支持曲线/柱状切换、`bps / B/s` 单位切换、鼠标悬停全泳道同步十字准星、后台标签页自动暂停轮询与低功耗模式）。
   - Wi-Fi 射频卡集成信道频谱占用条、发射功率、底噪、迷你速率图与一句人话空口洞察；同步呈现 5G NR 射频仪表与 ZWRT 生态速览（TurboACC / 温控风扇 / OpenClash / Open-Box / OTA）。
4. **全能终端洞察表 + 右侧滑出式 Inspector 详情抽屉**
   - 后端 `zwrt-dash.uc` 融合 `DHCP 租约` + `ARP` + `iw station dump`（RSSI、协商速率/频宽/MCS、Wi-Fi 4/5/6/7 代际、帧重传/丢帧率）+ 网桥 FDB（有线终端归属物理口）+ 内置轻量 OUI 厂商识别 + 随机 MAC 标注。
   - 支持搜索（快捷键 `/`）、按类型/弱信号/SSID 筛选、点击表头排序与可解释体验评分（0–100）。
   - 点击拓扑节点或终端行即可滑出右侧 Inspector 抽屉，查看实时会话信号曲线（含 `-75 dBm` 警戒虚线）、放大版 CNC 硬件温控视图，并支持将**自定义设备备注名、图标与告警策略持久化到路由器 `/etc/config/zwrt_dash`**。

## 目录结构

- `htdocs/luci-static/resources/view/zwrt-dash/{overview.js,overview.css,ap3000m-model.png}`
- `htdocs/luci-static/resources/zwrt_dash/{fmt.js,model.js,charts.js,topology.js,clients.js,drawer.js}`
- `root/usr/share/rpcd/ucode/zwrt-dash.uc`（兼容 `luci.zwrt_dash` 与 `luci.ap3000m_dash`）
- `root/usr/share/rpcd/acl.d/luci-app-zwrt-dash.json`
- `root/usr/share/luci/menu.d/luci-app-zwrt-dash.json`
- `root/etc/config/zwrt_dash` & `root/lib/upgrade/keep.d/luci-app-zwrt-dash`

## 本地自测

```sh
python3 -m unittest discover -s tests -p "test_*.py" -v
```
