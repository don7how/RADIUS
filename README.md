# RADIUS 工地值守台

[English](README.en.md) · [模型与 GPS 配置](docs/SETUP.md) · [许可与来源](NOTICE.md) · [隐私与安全](SECURITY.md)

RADIUS 是面向 Windows 的本地工地工作台。门岗记录车辆进出和装卸车次，调度页展示车辆轨迹与围栏告警。安装本地模型后，可从摄像头、照片或录像中估算人机距离、读取车牌、检查车斗装载状态。

**先跑演示。** 公开源码提供虚构场地、8 台模拟车辆和独立门岗台账。演示无需模型、显卡、Java 或联网地图。正式使用前请核实场地配置和各项素材的授权。

## 快速启动

在 Windows 10 或 11 x64 上安装 Python 3.11 或 3.12、Git 和现代浏览器。在 PowerShell 中运行以下命令。

```powershell
git clone https://github.com/don7how/RADIUS.git
cd RADIUS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app/serve.py --demo --data "$env:LOCALAPPDATA\RADIUS\Demo"
```

打开终端输出的 `RADIUS_READY` 行中的地址。默认端口为 4180，占用时自动换端口。按 Ctrl+C 停止服务。

- **车辆定位**　打开 `/tracking.html`，选择模拟调度，点击围栏演练。模拟车次独立于门岗台账。
- **车辆门岗**　打开 `/fleet.html`，手动登记测试设备 `EQ-TEST01`，查看在场车次。重新启动后仍可查到该记录。
- **安全半径**　打开首页，导入一张测试图片。演示模式使用固定模拟框，只用于检查交互和标定流程。识别数据不能用于现场决策。
- **装载检查**　打开 `/payload.html`。模型模式支持本地文件和摄像头。演示模式下推理接口返回 503。
- **训练结果**　打开 `/training_monitor.html`。放置本地 `runs/cis_detection_full/results.csv` 后可查看曲线。

## Windows 启动器

具备 .NET Framework 4.x 的 Windows x64 电脑可以用下面的命令编译启动器。首次生成的 `RADIUS.exe` 位于仓库根目录，双击启动演示。关闭启动器窗口会停止服务。启动器默认使用 `%LOCALAPPDATA%\RADIUS\SourceConsole`，可用 `RADIUS_DATA_DIR` 指定其他目录。

```powershell
.\.venv\Scripts\python.exe docs/desktop-source/build_windows.py
.\RADIUS.exe
```

完整视觉模式和 GPS 接入见[配置指南](docs/SETUP.md)。将演示和现场数据放在不同目录。工作台只监听本机回环地址。

## 使用边界

人机距离依赖机位、地面和检测框。告警可能漏报或误报。装载结果只反映可见物料状态，无法确定重量、容积或超载。实际作业须由现场人员复核，并执行独立安全措施。

项目代码采用 [AGPL-3.0](LICENSE)。公开仓库包含应用、启动器、配置样例及保留许可的第三方源码。数据集、模型权重、真实场地、影像、日志和业务数据库需单独管理。详见[许可与来源](NOTICE.md)。

[贡献指南](CONTRIBUTING.md) · [安全问题报告](SECURITY.md) · [引用方式](CITATION.cff)
