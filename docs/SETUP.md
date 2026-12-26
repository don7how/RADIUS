# 本地模型与 GPS 配置

[English](SETUP.en.md) · [返回首页](../README.md) · [许可与来源](../NOTICE.md)

## 视觉模式

先完成演示环境安装。建议使用 Windows x64、Python 3.11 和至少 16 GB 内存。默认选择可用的 CUDA 设备，否则使用 CPU。装载模型在 CPU 上启动慢，内存需求较高。按 [PyTorch 安装说明](https://pytorch.org/get-started/locally/) 选择与驱动匹配的 torch 和 torchvision。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-vision.txt
.\.venv\Scripts\python.exe -m pip install "geocalib @ git+https://github.com/cvg/GeoCalib.git@1dedb29f94fc11b896c5f572005978aeebccd67f"
```

仅使用可信、获准使用的本地文件。加载 PyTorch 检查点可能执行代码。以下路径相对仓库根目录。

| 功能 | 本地文件 | 来源 |
| --- | --- | --- |
| 人员与设备检测，视觉模式启动必需 | `runs/cis_detection_full/weights/best.pt` | 自备符合 [10 类顺序](../app/src/cis_classes.py) 的 Ultralytics 模型 |
| 自动透视 | `app/models/geocalib/geocalib-pinhole.tar` | [GeoCalib](https://github.com/cvg/GeoCalib) |
| 车牌识别 | `app/models/plate-reader/upstream/weights/yolo26s-plate-detect.pt` 和同目录 `plate_rec_color.pth` | [YOLO26-plate](https://github.com/we0091234/yolo26-plate) |
| 装载检查 | `app/models/payload/Qwen3-VL-2B-Instruct/` | [Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct/tree/89644892e4d85e24eaac8bacfd4f463576704203) 完整快照，含 `model.safetensors`、配置、处理器和分词器 |
| 训练曲线 | `runs/cis_detection_full/results.csv` | 自备 Ultralytics 训练记录 |

```powershell
.\.venv\Scripts\python.exe app/serve.py --data "$env:LOCALAPPDATA\RADIUS\Vision" --cpu
```

去掉 `--cpu` 可自动选择设备。启动器对应命令为 `.\RADIUS.exe --vision --cpu`。用 `/health` 检查检测模型和类别顺序。可选模型在首次使用时加载，缺失时相应功能会报错。首次使用前检查 [许可](../NOTICE.md)。

## 操作

- **安全半径**　固定机位，输入镜头中心离水平地面的实测高度。自动标定不稳定时，输入地面矩形两条相邻边的实测长度，按近左、近右、远右、远左顺序选点。用独立实测距离核对结果。镜头移动后重新标定。
- **门岗**　手动输入车牌或 `EQ-` 开头的设备号。确认识别结果后登记。预约、入场、开始作业、完成和离场均按车次记录。门岗业务日按上海时区计算。
- **装载检查**　选择车厢或铲斗，导入本地文件或启动镜头。录像默认每两秒采样一次。多目标时手动框选。关联在场车次后可确认保存一帧结果，保存动作不会推进作业状态。
- **定位**　演示道路两侧各 55 米，装卸位半径 100 米。连续两次有效定位确认状态变化。精度误差超过 60 米时暂缓判定，超过 120 秒无更新标为离线。实际场地参数需独立验证。

## 真实 GPS

在仓库外准备获准使用的场地 JSON，以[示例](../app/config/gps-site.json)为模板。坐标顺序为纬度、经度，WGS84。保留有效围栏、道路、封闭区、两个装卸位和演练分支。可选字段 `image` 指向本地授权底图，配套 `imageBounds` 和 `attribution`。页面会展示场地几何，配置中请勿放入密钥。

安装 Java 21 和以下依赖。安装脚本会校验 Traccar 6.17.0 官方便携包的 SHA-256。可用 `--archive` 指定已有 ZIP。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-gps.txt
.\.venv\Scripts\python.exe app/scripts/setup_traccar_gateway.py
$env:RADIUS_GPS_SITE = "$env:LOCALAPPDATA\RADIUS\site.json"
.\.venv\Scripts\python.exe app/serve.py --gateway --data "$env:LOCALAPPDATA\RADIUS\Vision"
```

从定位页读取本机 OsmAnd 地址。默认端口 15055，占用时自动换端口。Traccar 通过 `POST /gps/ingest/traccar` 转发 JSON，使用本机生成的 Bearer 令牌。现场设备须通过受控网关接入。用门岗档案绑定设备号与终端 ID。查看 [Traccar 转发说明](https://www.traccar.org/forward/) 和[数据保护说明](../SECURITY.md)。
