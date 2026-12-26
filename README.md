# RADIUS 工地值守台

[English](README.en.md) · [在线安装包下载](https://github.com/don7how/RADIUS/releases/latest) · [模型与 GPS 配置](docs/SETUP.md) · [许可与来源](NOTICE.md) · [隐私与安全](SECURITY.md) · [贡献指南](CONTRIBUTING.md)

**面向 Windows 的本地工地值守工作台：把门岗台账、车辆定位、电子围栏、人机安全半径、车牌识别和装载检查放进同一个浏览器界面，数据留在本机。**

RADIUS 面向施工现场的门岗、调度和安全值守人员。工作台由本机 Python 服务提供，浏览器只访问 `127.0.0.1`；台账与定位状态写入本地 SQLite，视觉推理在装有本地模型的机器上完成，不需要云账号，也不依赖在线地图瓦片。

仓库提供**源码、依赖声明、虚构场地配置和完整可运行的演示模式**。模型权重、真实场地几何、摄像头画面和业务数据库不在仓库内，由使用者在自己的环境中准备。

## 在线安装包：首次运行自动下载运行环境

[GitHub Releases](https://github.com/don7how/RADIUS/releases/latest) 提供在线安装包 `RADIUS-Setup-v1.0.0-Windows-x64.zip`（约 172 MB）。压缩包已内置图形启动器 `RADIUS.exe`、首次安装器 `RADIUS-Setup.exe`、完整 `app/` 与 `web/`、GeoCalib 源码与 pinhole 权重（110.7 MB）、YOLO26-plate 车牌权重（约 62 MB）、65 轮训练记录，以及上游镜像拿不到的自训练 CIS 检测权重 `runs/cis_detection_full/weights/best.pt`（20.8 MB）。

1. 将 ZIP 解压到较短且有写权限的目录，例如 `D:\RADIUS-Online`，双击 `RADIUS-Setup.exe`。
2. 首次运行显示下载进度：自动获取 Python 3.11.9 嵌入式运行时、`requirements.txt` 与 `requirements-vision.txt` 依赖、`kornia==0.9.0`，随后下载并校验 Qwen3-VL-2B-Instruct 快照；包内已有的 GeoCalib、车牌权重和 CIS 权重经哈希核验后直接跳过下载。全部完成后写入 `engine/runtime-ready.json` 并自动以完整视觉模式启动工作台；以后可直接运行 `RADIUS.exe --vision` 或再次运行 `RADIUS-Setup.exe`。
3. 每个组件按「官方源 → 国内镜像」顺序尝试，失败或长时间低速自动换下一个源并保留 `.part` 继续断点续传。Python 回退华为云、npmmirror、阿里云；pip 回退清华 TUNA、阿里云、中科大；Hugging Face 回退 `hf-mirror.com`；GitHub Release 权重回退 ghproxy.net、gh-proxy.com。自定义权重随包提供，不依赖第三方下载站。
4. 需要本机代理时执行 `RADIUS-Setup.exe --proxy http://127.0.0.1:7892`；也可设置 `HTTPS_PROXY` 环境变量。`RADIUS-Setup.exe --verify` 只核验已装组件，`--repair` 强制重新检查并补齐缺失文件。日志在 `%LOCALAPPDATA%\RADIUS\logs\bootstrap.log`。

在线引导器按 `requirements*.txt` 从镜像现场解析依赖版本，不保证与离线发行包固定的 Python/PyTorch 版本逐字节一致；默认提供完整视觉、门岗、安全半径、模拟定位与装载检查所需的 Python 组件，真实 GPS 网关的 JRE/Traccar 仍需按[配置指南](docs/SETUP.md)另行安装。首次初始化主要只需再下载 Python 依赖与约 4.07 GB 的 Qwen 快照，其余较小权重、应用代码和自训练权重已经随发布包携带。

## 功能总览

| 工作台 | 入口 | 核心能力 | 运行依赖 | 主要产出 |
| --- | --- | --- | --- | --- |
| 安全半径 | `/` | 识别 CIS 10 类人员与设备；单目画面地面测距；人员进入设备禁入半径告警；未戴安全帽提醒 | 演示：无。完整模式：CIS 检测权重，自动透视另需 GeoCalib | 画面标注、人车配对距离、越界人数、可导出的 JSON |
| 车辆门岗 | `/fleet.html` | 中国车牌检测与识别、人工核验、预约与临时到场、装卸/通行办理、超时与迟到统计、设备档案与 GPS 终端绑定 | 演示：手动台账可用。自动读牌需车牌权重 | 持久化的车次、状态轨迹、验牌记录、车牌裁图 |
| 车辆定位 | `/tracking.html` | 模拟调度或真实 GPS；地图轨迹；出入口岸/道路/封闭区电子围栏；告警与恢复记录 | 模拟：无。真实 GPS：Java 21、Traccar 6.17.0、`requirements-gps.txt` | 实时位置、活动状态、轨迹尾迹、围栏事件 |
| 装载检查 | `/payload.html` | 查看自卸车敞口车厢或挖掘机/装载机铲斗的可见料面；图片、录像抽帧或摄像头；人工框选；结果登记到在场车次 | `requirements-vision.txt`、Qwen3-VL-2B-Instruct 本地完整快照 | 逐帧目测结论、依据、目标框、可选登记到门岗事件 |
| 训练结果 | `/training_monitor.html` | 只读展示已导出的 Ultralytics 训练记录：轮数、损失、Precision/Recall、mAP 曲线、权重是否存在 | 无额外依赖 | 训练指标面板与曲线（不启动训练） |

四个业务页面在左侧导航互链；训练结果页由桌面启动器的「训练结果」按钮或直接访问路径打开。

## 业务流程如何衔接

- **门岗是车次的主账本。** 预约、到场、分派作业、开始、完成、离场都写入同一笔车次；停留时长、排队时长、作业时长和超时判断都由这份台账计算。
- **定位是独立的证据源。** 真实 GPS 的电子围栏告警只反映位置规则，不会自动改变门岗车次状态；门岗档案把车牌或 `EQ-` 设备号与 GPS 终端绑定，用于把位置对应到具体车辆或机械。
- **装载检查是目测补充。** 只有在场车次可以登记一帧确认后的目测结果；登记只是追加一条事件，不会推进作业阶段，也不能替代称重或计量。
- **安全半径是实时辅助。** 结果在浏览器内逐帧计算并显示，可导出当前帧 JSON，不写入门岗或定位数据库。
- **模拟调度与门岗台账分开。** 演示车队自带模拟车次用于展示定位和围栏，不会出现在真实门岗台账里；在门岗手动登记的设备与车次则真实落盘。

## 快速开始：先跑演示

演示模式只需要 Windows 10 或 11 x64、Python 3.11 或 3.12、Git 和现代浏览器。不需要显卡、模型权重、Java 或联网地图。在 PowerShell 中执行：

```powershell
git clone https://github.com/don7how/RADIUS.git
cd RADIUS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app/serve.py --demo --data "$env:LOCALAPPDATA\RADIUS\Demo"
```

基础依赖只有 FastAPI、Uvicorn、Pydantic、Shapely 和 python-multipart。终端打印 `RADIUS_READY|http://127.0.0.1:4180|0` 形式的就绪行，浏览器打开其中的地址即可；4180 被占用时会自动改用空闲端口，按 `Ctrl+C` 停止服务。`--data` 目录必须位于仓库 `web/` 之外，用于存放运行数据。

演示模式下可以验证以下内容：

- **车辆定位 `/tracking.html`**　默认进入「模拟调度」。内置 8 台模拟车辆在虚构场地沿道路循环运输，部分机械在装卸区作业。点击「安排随机越界」可立即触发一次越界演练；页面展示地图、车辆动态、轨迹和围栏告警记录。
- **车辆门岗 `/fleet.html`**　台账的真实 SQLite 逻辑完整可用。可手动新建预约、办理临时到场、分派作业、开始/完成/离场、登记验牌结果；例如以设备号 `EQ-TEST01` 临时到场，重启后记录仍在。自动读牌接口在演示模式下不可用。
- **安全半径首页 `/`**　可导入一张测试图片体验界面。演示模式不调用检测模型，只在画面上绘制固定的模拟目标框，用于检查标定、半径和交互流程；这些数据不能用于现场决策。
- **装载检查 `/payload.html`**　可以打开页面，但演示模式没有装载模型，推理接口返回 HTTP 503，并提示需要本地模型。
- **训练结果 `/training_monitor.html`**　将自行训练得到的 `runs/cis_detection_full/results.csv` 放到仓库对应目录后刷新页面，即可看到轮数、损失、精度指标与 mAP 曲线；未提供文件时显示空状态。

## 安全半径：单目人机距离与禁入告警

首页 `web/index.html` 是安全半径工作台，面向**固定机位、平坦作业地面**的短时逐帧评估。

### 识别类别

CIS 检测模型固定输出以下 10 类，顺序必须与 `app/src/cis_classes.py` 完全一致：

| ID | 模型类名 | 界面含义 | 在安全半径中的用途 |
| --- | --- | --- | --- |
| 0 | `PC` | 预制构件 | 识别并显示；静态构件不参与人机测距配对 |
| 1 | `PC-truck` | 预制构件运输车 | 设备侧，参与测距 |
| 2 | `dozer` | 推土机 | 设备侧，参与测距 |
| 3 | `dump-truck` | 自卸卡车 | 设备侧，参与测距 |
| 4 | `excavator` | 挖掘机 | 设备侧，参与测距 |
| 5 | `mixer` | 混凝土搅拌车 | 设备侧，参与测距 |
| 6 | `people-helmet` | 佩戴安全帽人员 | 人员侧，参与测距 |
| 7 | `people-no-helmet` | 未佩戴安全帽人员 | 人员侧，参与测距，并标记为未戴安全帽告警 |
| 8 | `roller` | 压路机 | 设备侧，参与测距 |
| 9 | `wheel-loader` | 装载机 | 设备侧，参与测距 |

### 输入、推理与交互

- **文件**：支持浏览器可解码的图片与视频（JPG、PNG、WEBP、MP4 等），单个文件不超过 200 MB，可拖放或选择。
- **摄像头**：点击开启后浏览器才请求摄像头权限，可枚举并选择具体视频设备。
- **逐帧节奏**：静态图片每次点击识别一帧；录像播放或摄像头实时模式下约每 500 ms 提交当前帧，上一帧未完成时跳过，不排队堆积。
- **识别参数**：默认置信度筛选阈值 0.35，可在 0.10–0.90 间调整；模型标识默认 `yolo26n`，默认推理地址为当前本机工作台。
- **演示开关**：非演示模式可勾选「使用真实 YOLO API」；取消勾选或演示模式下，前端使用固定模拟框。服务设置里还可填写外部推理地址与可选 Bearer Token，地址可手动修改。
- **结果展示**：在画面叠加人员、设备、危险半径区域和带置信度的标签；列出每个「人员 ↔ 设备」配对的地面估计距离、是否在半径内；汇总当前设备数、禁入区内人数、提醒数量、耗时与目标明细，可导出当前帧 JSON（包含标定参数、半径、配对结果和每个目标的告警状态）。

### 地面测距原理

1. **取接地点**：对每个目标框取底边中点作为与地面的接触估计。若目标框贴住画面底边或左右边，认为接地点被裁掉，不参与测距，并提示「部分接地点超出测量范围」。
2. **把像素映射到地面平面**：
   - **自动透视**：调用本地 GeoCalib（`geocalib-pinhole`）从作业区画面估计针孔相机内参和重力方向，返回 `fx/fy/cx/cy/up` 以及重力和视场不确定度。需要你填写镜头中心到地面的**实测垂直高度**（米），页面按像素射线与地面求交得到米制坐标。画面过小、过暗、缺少结构、地平线不稳定或误差超限时拒绝估计并建议改用手动标定。
   - **手动四点标定**：填写地面矩形两条相邻边的实测长度 AB 与 BC，然后按「近左 A → 近右 B → 远右 C → 远左 D」在画面中沿矩形边缘依次取点，构造单应映射。测距只在所选矩形范围内有效；角点交叉或过于接近会被拒绝。
3. **计算与告警**：对每个可测的人员与设备配对，计算两个接地点在米制地面坐标中的欧氏距离；距离 **≤ 当前设置半径** 即判定该人员进入该设备禁入区。半径滑杆范围为 **3–20 m，默认 8 m**。
4. **变化处理**：摄像头画面明显变化或切换/清除标定源时，自动透视与已填机高会重置并要求重新估算；自动标定不稳定时应改用手动标定，并在镜头移动后重新标定。摄像头机高按设备记录在浏览器本地存储中。

### 模型服务与接口

- 检测后端是 `app/frontend/cis-console/local_api.py` 挂载的本机 FastAPI 服务。它在启动时加载 `runs/cis_detection_full/weights/best.pt`，并校验模型类别名与顺序，不匹配会拒绝启动；`/health` 返回状态、模型文件名和类别列表。
- 安全半径检测入口为 `POST /safety/media`（文件帧）、`POST /safety/camera/frame`（实时帧）和 `POST /safety/perspective`（透视估计）；旧路径 `POST /v2/detect` 保留为弃用别名。并发推理受信号量限制，避免多个请求同时压占同一模型。
- 演示模式下这些安全推理 POST 路径统一返回 503，由前端绘制固定模拟框；`/health` 返回 `{"status":"ok","mode":"demo"}`。

> 单目测距依赖机位、地面平整度、检测框质量和接地点可见性。告警可能漏报或误报，必须结合现场人员复核和独立安全措施，详见[使用边界](#使用边界与已知限制)。

## 车辆门岗：读牌、预约与进出场台账

车辆门岗页 `web/fleet.html` 由读牌区、进出场台账和设备档案三部分组成，是唯一持久化车次流程的工作台。

### 车牌识别与人工核验

- **输入**：门岗图片/录像文件，或浏览器授权的入口摄像头。摄像头实时模式约每 500 ms 提交一帧，录像按播放抽帧，单选图片逐张识别。文件帧走 `POST /fleet/plates/media`，实时帧走 `POST /fleet/plates/camera/frame`。
- **模型链路**：YOLO26-plate 检测车牌与四角关键点，透视矫正后送入 OCR 网络；支持单层、双层车牌，输出号码、车牌颜色、布局、置信度和裁图缩略图。相关网络源码与许可位于 `app/third_party/yolo26_plate/`，权重需自备。
- **可读性检查**：对每个结果检查角点是否完整、矫正后像素尺寸、是否过暗或反光、对比度、模糊程度、是否符合大陆车牌格式及字符分是否过低，命中任一问题即标记为 `review`（页面展示原因），否则为 `readable`。
- **人工确认**：识别结果不会直接无条件入账。界面展示裁图与原因，由门岗人员核对后点击登记；也可完全手动输入车牌或 `EQ-` 开头的设备号。
- **号码规范化**：输入做 NFKC 规范化并转大写，去掉车牌中的空格、点、连字符等分隔；`EQ-` 设备号为 `EQ-` 加 2–17 位大写字母、数字或连字符。场内无牌机械使用 `EQ-` 编号，例如 `EQ-EX05`。

### 可选：入口摄像头自动签到

在门岗页开启入口摄像头并勾选「入口摄像头自动签到」后，同一浏览器门岗会话会将读取结果带到后端 `GateConsensus`：

- 只接受同一会话中**连续两帧**都清晰读到的号码；候选必须可读、平均置信度 **≥ 0.95**、符合内置大陆车牌正则，且会话间隔在 5 秒窗口内。
- 挂车号（以「挂」结尾）不自动签到，页面提示挂车牌需人工核对，自动签到以牵引车号为准。
- 同框出现多个清晰车号时放弃自动选择，提示人工确认实际到场车辆。
- 已经自动处理过的号码在本会话内不重复触发；若该车最近 300 秒内刚离场，摄像头签到会忽略这次重复读牌；已在场的车次不会重复新建。
- 自动签到的车次来源记为「门岗摄像头」，并保存识别证据（原文、可读性、原因、裁图）。

### 车次生命周期

台账字段包括车牌或设备号、设备类型、作业任务、货物、作业位/装卸位、承运方、停留提醒阈值（分钟，默认 90，范围 1–1440）以及各阶段时间戳。可办理动作与状态约束如下：

```text
planned（待到到场） ──到达/临时到场──▶ arrived（已到场）
   │                                        │
   └──取消──▶ cancelled                     ├──分派/变更安排（planned 或 arrived）
                                            ├──登记验牌结果（arrived / working / finished）
                                            ├──装载目测登记（arrived / working / finished，不改变阶段）
                                            ├──开始装货/卸货/场内作业──▶ working（作业中）
                                            │                                  │
                                            │                                  └──完成──▶ finished（已完工）
                                            │                                                   │
                                            └────────────── 通行：到场后直接离场 ───────────────┴──离场──▶ departed（已离场）
```

- **任务类型**：待分配、装货、卸货、通行、场内作业。只有装货、卸货、场内作业需要「开始」和「完成」；通行车次到场后可直接离场。
- **设备类型**：未分类、小客车、轻型货车、重型货车、自卸车、矿用自卸车、预制构件运输车、搅拌车、推土机、挖掘机、压路机、装载机、其他。其中工程设备类型映射到 CIS 类别（如自卸车→`dump-truck`、挖掘机→`excavator`、装载机→`wheel-loader`），用于设备档案与定位地图图标。
- **验牌复核**：对在场车牌可选择清洁、污损、遮挡并写入事件；`EQ-` 设备记录为设备标识检查，其余记录为人工验牌。
- **预约规则**：预约结束时间必须晚于开始时间；同一车牌不能有重叠的 `planned` 预约。到场时若该车已有未离场车次则返回「已在场」；系统只在当天预约中匹配唯一车次，存在多笔候选时必须从台账选择具体车次签到；没有预约则建立临时到场车次（即 walk-in/无预约）。
- **时间指标**：到达相对预约窗口分为无预约、待到场、逾期未到、提前到达、按时到达、迟到；`stay_minutes` 为到场至离场（或当前时刻）的分钟数，达到停留阈值即标记在场超时；装货/卸货的 `queue_minutes` 统计到场至开始作业的等待，`work_minutes` 统计开始至完成的作业时长。
- **业务日**：全部时间戳按 UTC epoch 秒存储，台账业务日固定按**上海时间（UTC+8）**的 00:00–24:00 计算；当日列表同时包含跨午夜仍在场的历史车次和预约落在当天的车次。
- **看板与筛选**：页面显示待到场、当前在场、迟到/逾期未到、在场超时四项统计；可按业务日期筛选，按全部/待到场/在场/迟到逾期/无预约/超时/待核对/已离场过滤，并搜索车牌、货物、作业位或承运方。页面每 10 秒自动刷新。
- **持久化**：`<数据目录>/fleet/visits.sqlite3`，WAL 模式，含 `fleet_assets`、`visits`、`events`、`load_checks` 四张表；事件表保留每次操作的时间、标签和备注。

### 设备档案与 GPS 终端绑定

`fleet.html#assets` 区维护设备档案：一个车牌或 `EQ-` 编号对应设备类型和一个 GPS 终端 ID，终端与档案一一对应，重复占用或并发改绑会返回冲突。档案列出该设备相关的当前在场、当天预约或当天已离场车次；绑定时间用于划断轨迹——终端改绑到新设备后，新设备从绑定时刻起的定位重新开始轨迹与告警判定。设备档案可通过页面或 `POST /fleet/assets/bind`、`POST /fleet/assets/unbind` 管理。

## 车辆定位：模拟调度与真实 GPS 电子围栏

车辆定位页 `web/tracking.html` 使用本地打包的 Leaflet 1.9.4 渲染场地图层（不加载在线瓦片），以 1 秒节奏刷新位置、活动状态、告警和围栏记录。

### 两种数据源

| 数据源 | 页面按钮 | 数据来源 | 是否持久化 |
| --- | --- | --- | --- |
| 模拟调度 | 「模拟调度」 | 进程内 `DemoFleet`，8 台虚构车辆走加速运输循环，几何判定与真实模式共用同一套 `update_track` 规则 | 否，重启后重新开始 |
| 真实 GPS | 「真实 GPS」 | Traccar 转发到 `POST /gps/ingest/traccar` 的终端定位，写入本地 SQLite | 是，`<数据目录>/gps/positions.sqlite3` |

演示模式只挂载模拟定位接口，并禁用「真实 GPS」按钮；完整视觉模式同时提供两类接口。

### 场地几何与三条围栏规则

场地是一个 WGS84 坐标（顺序为纬度、经度）的 JSON，样例为 `app/config/gps-site.json`。服务以 `center` 为原点做局部米制等距投影，用 Shapely 构建几何：

- `fence`：作业场界多边形；`road`：允许通行的运输道路折线；`closed`：封闭区多边形；`pads`：装卸作业点列表，每个带名称和坐标。
- `roadRadius`：道路两侧允许的走廊缓冲半径；`padRadius`：每个装卸点的圆形作业半径。**允许区域 = 道路折线缓冲 ∪ 所有装卸点缓冲**。
- `branches`：演练分支路径，`kind` 可为 `exit`、`road`、`closed`，用于随机越界演练。
- 可选 `image`、`imageBounds`、`attribution`：本地获准使用的底图及署名，页面直接绘制；没有底图时仍显示几何图层。`--gateway` 启动前会校验选中的场地文件几何有效。

内置虚构样例参数：`center=[0,0]`，名称「示范工地」，道路两侧各 55 m，装卸位半径 100 m，两个装卸点「采装区」「卸料区」，并含三条演练分支。**这些是演示参数，真实场地必须独立测量和验证。**

| 规则标签 | 中文含义 | 触发条件（超过精度死区后） |
| --- | --- | --- |
| `exit` | 超出作业场界 | 定位点在 `fence` 多边形之外 |
| `closed` | 进入封闭区 | 定位点在 `closed` 多边形之内 |
| `road` | 偏离运输道路 | 定位点不在允许区域（道路缓冲与装卸点缓冲的并集）内 |

判定按 `exit` → `closed` → `road` 顺序取第一个命中的规则。每条边界使用 `max(8 m, 当前定位精度)` 的死区：进入规则需越过死区，恢复到边界另一侧也需越过死区才解除，避免定位抖动造成告警反复。

### 定位质量、确认与轨迹

- **精度过滤**：水平精度 `accuracy > 60 m` 的定位视为不可用，不改变围栏状态，质量记为 `poor`，活动状态显示「定位精度不足」；这类点也不追加到轨迹。演示车固定精度 4 m。
- **两帧确认**：状态变化需要**连续两次**有效定位落在同一新状态才生效（两次间隔不超过 120 秒）；单次越界只记为待确认候选。这用于抑制瞬时漂移造成的误告警，也意味着真实越界告警会有至少一次上报周期的延迟。
- **告警生命周期**：从无告警变为规则告警时产生 `open` 事件；从规则 A 变为规则 B 时先产生 A 的 `changed` 再产生 B 的 `open`；回到正常时产生 `resolved`。事件含终端 ID、车辆名、规则、阶段、时间、经纬度，最近 60 条按倒序在页面展示。
- **轨迹尾迹**：每个终端保存最近 80 个不重复有效定位点；超过 120 秒没有新定位则 UI 标记离线，下一次有效定位会从新位置重新开始尾迹。终端绑定关系改变后的首条新定位会清除旧设备的轨迹和告警状态。
- **活动状态**：在装卸点缓冲半径内且速度低于 2 km/h 显示对应「停留」，高于阈值显示「通行」；场界内低速显示「场内停留」，其余为「停留中」或「行驶中」。真实 GPS 的速度由 Traccar 的节换算为 km/h（×1.852），同时保留航向、精度和到道路距离等字段。
- **端点行为**：上报定位 `valid=false` 或 `outdated=true` 被忽略并返回 `accepted:false, reason:"invalid_fix"`；`fixTime` 超前服务器时间 120 秒以上返回 422；时间戳不新于已保存记录的重复/旧定位返回 `accepted:false, reason:"duplicate_or_older"`。入口要求请求头 `Authorization: Bearer <本机生成令牌>`，使用常量时间比较。

### 内置 8 台模拟车辆

| 终端 ID | 页面名称 | 档案编号 | 类别与主要活动 |
| --- | --- | --- | --- |
| `DEMO-01` | 矿用自卸车 01 | `EQ-DEMO01` | 矿用自卸车，矿石重载运输，往返采装区 |
| `DEMO-02` | 预制构件运输车 02 | `EQ-DEMO02` | 预制构件运输车，预制构件运往卸料区 |
| `DEMO-03` | 搅拌车 03 | `EQ-DEMO03` | 搅拌车，混凝土运往卸料区 |
| `DEMO-04` | 自卸车 04 | `EQ-DEMO04` | 自卸车，砂石运往卸料区 |
| `DEMO-05` | 挖掘机 05 | `EQ-EX05` | 挖掘机，采装区定点挖装 |
| `DEMO-06` | 装载机 06 | `EQ-LD06` | 装载机，采装区铲装转运 |
| `DEMO-07` | 推土机 07 | `EQ-DZ07` | 推土机，卸料区场地整平 |
| `DEMO-08` | 压路机 08 | `EQ-RL08` | 压路机，运输道路段道路碾压 |

模拟按 **16 倍速**推进，每 3 个模拟秒推进一次；真实时间流逝会换算成模拟时间，页面长时间无人查看后恢复时最多补算 30 秒真实时间对应的进度。运输车在道路两端装卸、可在装卸点停留，机械在各自作业路径往返；页面显示速度、航向、活动、往返趟数等。`DemoFleet` 会按 350–520 个模拟秒的随机间隔自动安排一台运输车驶入某个演练分支；点击「安排随机越界」可立即指定一次演练，已有车辆在演练途中时返回 `scheduled:false`。演练车辆的状态由与真实定位相同的 `update_track` 计算。

### 接入真实 GPS（Traccar）

真实定位链路为：**车载终端 → Traccar（仅本机 OsmAnd 协议接收器）→ JSON 转发 → RADIUS `/gps/ingest/traccar`**。

1. 在仓库外准备获准使用的场地 JSON（模板 `app/config/gps-site.json`），放入真实几何、两个装卸位和演练分支；配置中不要写密钥。
2. 安装 Java 21 与 `.\.venv\Scripts\python.exe -m pip install -r requirements-gps.txt`。执行 `app/scripts/setup_traccar_gateway.py` 会下载官方 **Traccar 6.17.0** 便携包并校验 SHA-256，解压到 `app/runtime/gps/traccar-6.17.0`，不注册 Windows 服务，也不修改现有 Traccar 安装。离线环境可用 `--archive` 指定已有的官方 ZIP。
3. 设置 `$env:RADIUS_GPS_SITE` 指向场地文件，然后以 `--gateway` 启动完整模式：`.\.venv\Scripts\python.exe app/serve.py --gateway --data "$env:LOCALAPPDATA\RADIUS\Vision"`，或使用启动器 `.\RADIUS.exe --vision --gateway`。`--gateway` 不能与 `--demo` 同用，且必须已安装检测模型。
4. 启动时服务在回环地址寻找空闲端口（优先 15055）启动 Traccar，只启用 OsmAnd 接收协议、内存数据库、关闭 Web 控制台、地理编码、限速等无关组件；配置文件 `gps/traccar-local.xml` 内含随机生成的转发令牌，令牌同样保存在 `gps/ingest.token`，仅用于本机转发认证。
5. 在定位页的「场地说明、围栏规则与 GPS 接口」中读取本机 OsmAnd 地址并配置到现场终端/受控网关上。Traccar 以 `forward.type=json`、`Authorization: Bearer <token>` 转发到 `http://127.0.0.1:<工作台端口>/gps/ingest/traccar`。现场远端设备应通过受控网关接入，不要将本机接收器暴露到公网。
6. 在门岗「设备档案」把终端 `uniqueId` 绑定到对应车牌或 `EQ-` 设备，随后在定位页切换「真实 GPS」即可看到车辆、轨迹、围栏状态及关联车次入口。

完整步骤、模型路径和注意事项见 [本地模型与 GPS 配置](docs/SETUP.md)；令牌和数据保护要求见 [隐私与安全](SECURITY.md)。

## 装载检查：车厢与铲斗可见料面

`web/payload.html` 是独立的装载检查工作台，用于观察自卸车敞口车厢或挖掘机/装载机铲斗的可见装载状态，并可按录像时间回看每一帧的结论。

### 输入与目标

- **检查对象**：自卸车/敞口货车车厢（`truck`，默认）或挖掘机/装载机铲斗（`bucket`）。
- **来源**：本地图片或录像（单个文件不超过 200 MB），或浏览器授权的装载区摄像头。录像按选择的间隔抽帧：**默认每 2 秒**，可选每 1、2、4 秒；摄像头方式在每帧完成后约 0.7 秒再进行下一次捕获与推理。
- **目标定位**：默认自动定位车斗。若画面同时出现多个同类设备，可点击「手动框选车斗」在画面拖出归一化选区，只分析该区域；「恢复自动定位」清除选区。逐帧结果和历史统计显示在下方「逐帧结果」，点击录像记录可回看对应画面。

### 本地模型判定流程

1. **CIS 检测器给出候选**：车厢目标使用 `dump-truck`（类 3）检出的框，铲斗使用 `excavator`/`wheel-loader`（类 4、9）检出的框。若第二大同类候选的面积超过最大候选的 43%，直接返回「无法判断」并要求人工框选，避免误测旁边设备。候选框会外扩（车厢 15%，铲斗 30%）以容纳伸出车体的铲斗。
2. **Qwen3-VL 定位与判定**：对裁剪区域先用 Qwen3-VL-2B-Instruct 定位敞口车厢或铲斗内部区域（手动框选时跳过此步），再检查可见性、判断料面、生成简短描述。像素过少（框小于约 48×40 或定位后内部区域小于约 55×32）、灰度动态范围过低的画面直接返回「无法判断」。
3. **多信号印证**：模型分别对可见性（A 可见/B 不可见）和装载类别（满/部分/空/无法判断）计算候选字母的 softmax 概率，并结合自由描述中的语义关键词互相印证；只有当概率与描述同时支持时才给出确定标签，否则返回 `unknown` 要求人工复核。对明显堆高并描述为高出斗沿的情况，会额外用一次料沿分类复核（需分类概率 ≥ 0.92 且原满斗概率 ≥ 0.55）才确认 `full`。模型以本地快照离线加载，CUDA 可用时优先使用（bf16/fp16），否则 CPU float32。

输出标签与含义：

| 代码 | 界面标签 | 含义 |
| --- | --- | --- |
| `full` | 目测接近满载 | 可见物料接近斗沿或明显高于斗沿，剩余容量很小 |
| `partial` | 有料、未满 | 可见物料，但斗内仍有明显余量 |
| `not_full` | 目测未满 | 多个信号均支持未满，但空斗与少量物料仍需复核 |
| `empty` | 空斗或仅有残留 | 以裸露底板或少量残料为主 |
| `unknown` | 无法判断 | 画面看不到内部/斗沿、过暗、目标过小、多个同类目标、描述与分类不一致等，需要人工复核或重新取景 |

每个结果包含标签、中文依据、目标类型、归一化框、聚焦方式（全景/手动选区/CIS 设备定位/视觉车斗定位等）、模型名、是否需要复核和推理耗时（毫秒）。

### 登记到门岗车次

- 从在场车次详情点击「检查本车次装载状态」进入 `payload.html?visit=<id>`，页面会读取车次信息。只有从这样关联的在场车次发起的非抽样实测帧，且结果不是 `unknown` 时，服务端才签发一个随机一次性的 `ticket`（600 秒内有效、绑定该车次、内存最多保留 256 个）。
- 点击「确认本帧并登记到车次」调用 `POST /payload/visits/{id}/confirm`，把该帧的目测标签、目标类型、模型名和可选录像时间点（秒）追加为车次的一条「装载目测」事件。票据重复提交是幂等的；过期、不属于该车次或车次已离场的确认会被拒绝。
- **登记只是记录目测结果，不改变车次阶段，也不会推进到场/作业/离场流程。** 装载检查页面上的实时结论只用于辅助目测；它不输出吨数、体积百分比或称重结论，不能据此认定超载或合规。

### 装载模型位置

完整 Qwen3-VL-2B-Instruct 快照（含 `model.safetensors`、配置、处理器和分词器）放在 `app/models/payload/Qwen3-VL-2B-Instruct/`。安装依赖见 `requirements-vision.txt` 与[配置指南](docs/SETUP.md)。首次使用某台机器时装载模型加载可能较慢且内存占用较高；权重缺失时该站返回 503「装载模型未就绪」。

## 训练结果：只读查看 Ultralytics 训练记录

`web/training_monitor.html` 与 `/training/*` 接口是只读监控面板，不负责启动、恢复或修改训练任务。它读取仓库根目录下的 `runs/cis_detection_full/`：

- `results.csv`：Ultralytics 按轮导出的结果表（支持 UTF-8 BOM）。页面显示已完成轮数、最新一行指标，包括 `train/box_loss`、`train/cls_loss`、`val/box_loss`、`val/cls_loss`、`metrics/precision(B)`、`metrics/recall(B)`、`metrics/mAP50(B)`、`metrics/mAP50-95(B)`，并绘制 mAP50 与 mAP50-95 随轮次变化的折线。
- `weights/best.pt`、`weights/last.pt`：仅检查是否存在及最佳权重的修改时间，用于提示权重是否已生成，不会加载训练。
- 可选图表文件 `results.png`、`labels.jpg`、`train_batch0.jpg`、`val_batch0_pred.jpg` 可通过 `/training/plot/<文件名>` 获取；只允许白名单内的文件名，其他返回 404。

无 `results.csv` 时返回空列表并显示空状态；页面每 4 秒刷新一次。接口包括 `GET /training/status`、`GET /training/series`、`GET /training/results.csv`。

## 运行模式、模型清单与 Windows 启动器

### 三种启动组合

`app/serve.py` 始终需要 `--data <目录>`，并根据参数组合启用不同能力：

| 模式 | 命令要点 | 已启用能力 | 额外前置条件 |
| --- | --- | --- | --- |
| 演示 | `app/serve.py --demo --data <DIR>` | 门岗完整台账（手动来源）、模拟调度与演练、固定模拟框安全半径页、训练结果页 | 仅 `requirements.txt` |
| 完整视觉 | `app/serve.py --data <DIR>`（可加 `--cpu`） | 真实 CIS 检测、GeoCalib 自动透视、车牌读牌、装载检查、门岗与模拟/真实定位 | `requirements-vision.txt`、GeoCalib、必需与可选模型文件 |
| 完整视觉 + GPS 网关 | `app/serve.py --gateway --data <DIR>` | 上一行全部能力，另启动本机 Traccar 接收器并开放真实定位接入 | `requirements-gps.txt`、Java 21、已安装 Traccar、`RADIUS_GPS_SITE` |

- 默认自动选择可用的 CUDA 设备，否则回退 CPU；`--cpu` 通过屏蔽 CUDA 强制 CPU。视觉模式建议 Python 3.11、Windows x64、至少 16 GB 内存；CPU 上装载模型启动慢、内存需求高。`requirements-vision.txt` 中的 torch/torchvision 需按 [PyTorch 安装说明](https://pytorch.org/get-started/locally/) 与本机驱动匹配。
- `--gateway` 只能用于视觉模式；直接运行 `serve.py` 不带 `--demo` 即进入完整视觉模式，因此缺少检测权重会启动失败而不是静默降级。
- 服务启动时把模型相关环境设为离线（如 `HF_HUB_OFFLINE=1`、`YOLO_OFFLINE=1`、`YOLO_AUTOINSTALL=false`、`USE_TENSORRT=false`、`USE_SAHI=false`），缓存与日志写入 `--data` 目录，不在运行时自动下载模型或执行安装。
- `--parent-stdin` 为桌面启动器使用：标准输入关闭时工作台自动退出并回收 Traccar 子进程。

### 本地模型清单

以下路径相对**仓库根目录**。仓库不附带权重，需自行提供并遵守各自许可：

| 功能 | 放置位置 | 要求与来源 |
| --- | --- | --- |
| 人员与设备检测（完整模式启动必需） | `runs/cis_detection_full/weights/best.pt` | 自备符合 CIS 10 类顺序的 Ultralytics 模型；类别名或顺序不符会被 `/health` 校验拒绝 |
| 自动透视（可选） | `app/models/geocalib/geocalib-pinhole.tar` | [GeoCalib](https://github.com/cvg/GeoCalib)；另需按其说明安装固定提交 `1dedb29f94fc11b896c5f572005978aeebccd67f` 的 Python 包，缺少时自动透视返回 503，仍可手动四点标定 |
| 车牌识别（可选） | `app/models/plate-reader/upstream/weights/yolo26s-plate-detect.pt` 与同目录 `plate_rec_color.pth` | [YOLO26-plate](https://github.com/we0091234/yolo26-plate)；缺失时读牌接口返回 503 |
| 装载检查（可选） | `app/models/payload/Qwen3-VL-2B-Instruct/` | [Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct/tree/89644892e4d85e24eaac8bacfd4f463576704203) 完整快照，含 `model.safetensors`、配置、处理器、分词器；缺失时返回 503 |
| 训练结果（可选） | `runs/cis_detection_full/results.csv`、`weights/best.pt` | 自备 Ultralytics 训练输出，只读展示 |

完整视觉模式启动时只强制加载检测模型；透视、车牌、装载模型在各自首次使用时惰性加载。加载 PyTorch 检查点可能执行代码，只使用可信、获准的本地文件。

### Windows 桌面启动器

在具备 .NET Framework 4.x 的 Windows x64 上，可用 WinForms 启动器 `RADIUS.exe` 管理本地工作台。它由仓库内 `docs/desktop-source/Launcher.cs` 用系统自带的 `csc.exe` 编译：

```powershell
.\.venv\Scripts\python.exe docs/desktop-source/build_windows.py
.\RADIUS.exe
```

- 构建脚本在仓库根目录生成 64 位 `RADIUS.exe`；若该文件已存在会报错退出，需要先移走旧文件再构建。启动器优先使用根目录 `engine/python/` 的内置解释器（发行包形态），否则使用源码环境的 `.venv\Scripts\python.exe`。
- **默认启动演示模式**。`RADIUS.exe --vision` 启动完整视觉模式；`--vision --cpu` 强制 CPU；`--vision --gateway` 同时启动 GPS 接收器；按住 Shift 启动等同于 `--cpu`；`--background` 隐藏启动；`--stop` 请求已运行的实例退出。同一数据目录只允许一个实例，重复启动会激活既有窗口并打开工作台页面。
- 启动器把工作台作为子进程拉起，通过 Windows Job 对象与标准输入管道托管；关闭启动器窗口会通知并停止工作台及其 Traccar 子进程。优先用本机 Edge 的应用窗口打开页面，否则用默认浏览器。窗口提供「打开工作台」「训练结果」「数据与日志」按钮。
- 启动器默认数据目录为 `%LOCALAPPDATA%\RADIUS\SourceConsole`，环境变量 `RADIUS_DATA_DIR` 可覆盖；`logs\desktop.log` 记录工作台输出并在超过 2 MB 时轮换为 `desktop.log.previous`。

## 数据目录、配置与备份

### 本地存储布局

`--data`（或启动器数据目录）下由程序创建并维护：

| 路径 | 内容 |
| --- | --- |
| `fleet/visits.sqlite3` | 车次、设备档案与绑定、操作事件、装载确认票据；可含车牌、OCR 裁图、承运方和现场记录 |
| `gps/positions.sqlite3` | 真实 GPS 终端的当前状态（含最近轨迹与告警状态）及最近围栏事件 |
| `gps/ingest.token` | 自动生成的真实 GPS 转发 Bearer 令牌（敏感） |
| `gps/traccar-local.xml`、`gps/traccar.log` | 本机 Traccar 接收器配置（含令牌）与日志 |
| `logs/gateway-start.log`、`logs/desktop.log` | 网关启动输出、桌面启动器日志 |
| `cache/huggingface`、`cache/yolo`、`cache/torch`、`cache/mpl` | 模型与绘图库缓存目录 |
| `session.json` | 服务运行期间记录当前 origin、GPS 端口和进程号，退出时删除 |

此外：训练结果始终来自仓库内 `runs/cis_detection_full/`；浏览器本地存储会按摄像头设备保存安全半径页填写的镜头高度；安全半径导出 JSON 由浏览器直接下载，不经过服务端持久化；演示车队只存在于进程内存。将演示数据与现场业务数据放在不同 `--data` 目录，避免测试记录混入真实台账。备份或迁移前先停止工作台，再复制整个数据目录；不要只复制正在写入的 SQLite 单文件。令牌泄露时停止接收器、删除/轮换令牌并更新 Traccar 转发配置。

### 相关环境变量与参数

| 名称 | 作用 |
| --- | --- |
| `--data <DIR>`（`serve.py`，必填） | 运行数据根目录，解析后不能位于 `web/` 内 |
| `--demo`、`--cpu`、`--gateway`、`--parent-stdin` | 演示模式、强制 CPU、启动 GPS 网关、随父进程标准输入关闭而退出 |
| `RADIUS_DATA_DIR` | 仅桌面启动器读取，覆盖默认数据目录 |
| `RADIUS_GPS_SITE` | `--gateway` 必填，指向获准使用的场地 JSON（默认样例仅供演示） |

服务始终使用 `TrustedHostMiddleware` 只允许 `127.0.0.1` 与 `localhost`，监听套接字绑定 `127.0.0.1`（4180 被占用则改用系统分配的空闲端口）；CORS 在完整模式下只允许当前桌面 origin，在开发模式下默认仅允许 `http://127.0.0.1:4173` 与 `http://localhost:4173`。

## HTTP 接口速览

所有接口由本机工作台提供，默认静态页面在 `/`，JSON 接口按下列前缀分组。带副作用的门岗、装载确认、演练接口会校验 `Origin` 必须为本机控制台。

| 方法与路径 | 用途 |
| --- | --- |
| `GET /health` | 健康检查。演示返回模式；完整模式返回状态、模型文件名和类别列表（同时触发必需检测模型校验） |
| `POST /safety/media`、`POST /safety/camera/frame` | 上传图像帧（multipart 字段 `image`）执行 CIS 10 类检测，返回 `detections` 与耗时；`model` 表单字段仅回显标识 |
| `POST /safety/perspective` | 上传图像帧估计针孔相机透视，返回 `fx/fy/cx/cy/up`、误差与尺寸；不可靠返回 422，模型缺失返回 503 |
| `POST /v2/detect` | 已弃用的检测兼容路径，行为同 `/safety/media` |
| `POST /fleet/plates/media`、`POST /fleet/plates/camera/frame` | 上传图像帧识别中国车牌，返回 `plate_status` 与 `plates[]`；实时入口可带门岗会话 UUID 以参与连续帧自动签到共识 |
| `GET /fleet/assets` | 返回可选设备类型 `kinds` 与设备档案（含当前相关车次） |
| `POST /fleet/assets/bind`、`POST /fleet/assets/unbind` | 绑定/解绑 `plate`（车牌或 `EQ-` 编号）、`vehicle_kind`、`terminal`（及改绑时 `previous`） |
| `GET /fleet/visits?day=YYYY-MM-DD`、`GET /fleet/visits/{id}` | 按上海业务日列出车次，或读取单车次详情（含事件、OCR 证据、关联档案） |
| `POST /fleet/book`、`POST /fleet/arrivals` | 新建预约（含 `planned_from`、`planned_to`）；登记到场/临时到场（可带 OCR `evidence`） |
| `POST /fleet/visits/{id}/actions` | 办理车次动作：`arrive`（预约签到）、`assign`、`inspect`、`start`、`finish`、`depart`、`cancel` |
| `GET /gps/site`、`GET /gps/demo`、`POST /gps/demo/drill` | 场地几何与规则、模拟车队快照、立即安排随机越界演练（完整模式同样提供） |
| `GET /gps/live` | 真实 GPS 最新状态与最近 60 条事件，并附加终端绑定的设备档案及绑定前后标记（仅完整模式） |
| `POST /gps/ingest/traccar` | Traccar JSON 定位转发入口，需 Bearer 令牌（仅完整模式） |
| `POST /payload/media`、`POST /payload/camera/frame` | 装载检查上传帧：multipart 字段 `image`、`target`（`truck` 或 `bucket`）、可选归一化 `roi` JSON 数组、`visit_id`、`offset` 等；返回目测结果，符合条件时附 `ticket` |
| `POST /payload/visits/{id}/confirm` | JSON 请求体 `{"ticket":"…"}`，把对应帧结果登记为车次事件 |
| `GET /training/status`、`GET /training/series`、`GET /training/results.csv`、`GET /training/plot/{filename}` | 读取训练状态、逐轮指标、原始 CSV 与白名单训练图表 |

## 项目结构

```text
RADIUS/
├── app/
│   ├── serve.py                    # 本机服务入口：端口/数据目录/模式/静态站点/Traccar 子进程
│   ├── config/gps-site.json        # 虚构场地几何：场界、道路、封闭区、装卸点、演练分支
│   ├── frontend/cis-console/       # 本机 API：local_api、fleet_api、gps_api、payload_api、training_monitor_api
│   ├── src/
│   │   ├── cis_classes.py          # CIS 10 类名称、ID 与人员/机械/车辆集合
│   │   ├── fleet_store.py          # SQLite 门岗台账与状态机
│   │   ├── fleet_assets.py         # 车牌/设备号规范化与设备类别映射
│   │   ├── gps_tracking.py         # 场地投影、围栏规则、LiveFleet 持久化与 Traccar 令牌
│   │   ├── gps_demo.py             # 8 台模拟车辆、运输循环与随机越界演练
│   │   ├── site_plates.py          # 车牌检测、角点矫正、OCR、可读性检查
│   │   ├── site_perspective.py     # GeoCalib 自动透视
│   │   └── site_payload.py         # Qwen3-VL 车斗定位、可见性/装载分类与描述印证
│   ├── examples/YOLO_server_api/   # YOLO 推理适配：解码、设备选择、结果整理
│   ├── third_party/yolo26_plate/   # 保留上游许可的车牌 OCR/解码/双层处理源码
│   ├── scripts/                    # Traccar 下载校验配置与启动脚本
│   └── runtime/                    # 由安装脚本生成的 Traccar 运行目录
├── web/                            # 静态前端：index/fleet/tracking/payload/training_monitor 与脚本样式
│   └── vendor/leaflet/             # 本地 Leaflet 1.9.4
├── docs/
│   ├── SETUP.md / SETUP.en.md      # 模型、视觉模式、GPS 详细配置
│   ├── desktop-source/             # Launcher.cs 与 build_windows.py
│   └── licenses/、CIS-Dataset-LICENSE.txt
├── requirements.txt                # 演示与基础服务依赖
├── requirements-vision.txt         # 视觉依赖
├── requirements-gps.txt            # 真实 GPS 依赖
├── NOTICE.md / SECURITY.md / CONTRIBUTING.md / CITATION.cff
└── README.md / README.en.md
```

## 架构与设计取舍

- **本地优先、回环绑定。** 浏览器静态页面由同一个 FastAPI 进程提供，默认无需构建前端；工作台只监听 `127.0.0.1`，不使用云数据库、账号体系或遥测服务。普通读取接口没有用户级认证，假设运行在可信本机账户下。
- **薄后端、领域逻辑集中。** `app/src/` 放置业务规则（台账状态机、围栏几何、模型后处理），`app/frontend/cis-console/` 只做本机 API 适配；重推理通过线程池移出事件循环，并用锁/信号量避免并发压垮模型，SQLite 使用 WAL 和显式事务。
- **数据与模型分离。** 源码、虚构几何和演示逻辑在仓库中；权重、真实场地、影像、日志、令牌和台账在运行环境单独管理，便于按各自许可和保密要求处理。
- **演示与真实路径共用规则。** 例如模拟车辆直接调用真实围栏 `update_track`，门岗台账在演示模式下也是真实 SQLite 实现；仅模型推理在演示中被模拟框或 503 替代。
- **普通图片/录像由浏览器解码抽帧。** 视频分析只在用户点击后开始；人脸身份识别、跨帧人员 ReID、云上传均不在当前实现中。

## 使用边界与已知限制

- **安全半径是辅助估计，不是防护系统。** 单目像素测距依赖固定机位、平坦地面、正确的镜头高度和接地点完整可见；遮挡、弯腰/坐姿、目标框贴边、镜头移动、坡地或标定误差都会让估计偏离。只有画面内可测的配对会计入越界判断，未检出的目标不会被计入。未戴安全帽提醒同样来自逐帧检测结果，可能漏检或误检。告警需要现场人员复核，并配合独立的现场安全管理制度与措施。
- **装载检查只描述可见外观。** 近满/未满/空斗是特定视角下的可见料面判断，不能换算吨数、体积、密度或称重结果，也不能确定合法载重或超载；封闭车厢、篷布遮挡、夜间、逆光、雨雾、扬尘、过远或过小目标会返回无法判断或需要人工框选。确认登记只是把目测记录挂到车次，不能替代地磅、量方或正式检验。
- **定位告警是调度线索。** 围栏结果取决于终端上报坐标、精度和场地几何正确性；室内、峡谷、遮挡、漂移、终端时钟或网关异常都可能造成误报或漏报。演示参数是虚构示例，真实阈值需要按现场实测校准；不要将模拟数据当作实际车辆位置。
- **车牌识别需要人工核对。** 污损、遮挡、倾斜、反光、夜间或特殊号牌可能读错或读不全；挂车牌不自动签到，所有自动或人工识别结果在登记前都应由门岗核对裁图和原文。
- **不构成认证或合规结论。** 本项目为工程辅助工具，输出不替代持证安全人员、称重计量设备、法定检验或现场管理制度；使用者需自行确认部署所在地区的隐私、劳动和数据保护义务。

## 隐私、许可与来源

- **隐私与安全。** 门岗台账可能保存车牌、车次、设备绑定、车牌裁图和承运信息；GPS 目录保存位置轨迹、告警和转发令牌；日志和浏览器标定也可能暴露现场信息。请事先确认处理依据与告知要求，限定采集范围，限制数据目录及备份访问，设定保留期并定期清理。安全问题请按 [SECURITY.md](SECURITY.md) 的 GitHub 私密漏洞报告流程提交，复现只用虚构数据，不要公开真实车牌、位置、凭据、数据库、截图或日志。
- **许可证。** 本项目源码以 [GNU Affero General Public License v3.0 only](LICENSE)（AGPL-3.0-only）发布。通过修改后的程序向网络用户提供服务时，须按 AGPL 第 13 条向这些用户提供对应版本的完整源码；分发可执行文件时遵守第 6 条。界面源码链接当前指向本仓库，修改部署后应更新为实际运行版本地址。
- **第三方与独立素材。** 第三方组件保留各自署名与许可，完整清单见 [NOTICE.md](NOTICE.md)：Ultralytics（AGPL-3.0 或另行商业授权）、YOLO26-plate（AGPL-3.0，修改说明见其 NOTICE）、GeoCalib（代码 Apache-2.0、权重 CC BY 4.0）、Traccar 6.17.0（Apache-2.0）、Qwen3-VL-2B-Instruct（Apache-2.0）、Leaflet 1.9.4（BSD-2-Clause）。仓库不包含模型权重、训练数据、真实场地、影像或业务数据库；[CIS-Dataset](https://github.com/XZ-YAN/CIS-Dataset) 标注为 CC BY-NC 4.0，训练权重的使用与分发权限需结合来源、训练条件与授权自行核实。

## 参与和引用

- 复现问题请先用[演示模式](#快速开始先跑演示)，提交时附 Windows 与 Python 版本、受影响工作台、步骤、预期与实际结果；界面、接口或路径变化时同步更新中英文文档。细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 使用本项目请引用仓库及所用提交，BibTeX 元数据见 [CITATION.cff](CITATION.cff)。
- 进一步阅读：[本地模型与 GPS 配置](docs/SETUP.md) · [English README](README.en.md) · [许可与来源](NOTICE.md) · [隐私与安全](SECURITY.md)。
