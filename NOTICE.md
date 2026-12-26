# 许可与来源 / Licensing and credits

## 发行范围 / Scope

RADIUS 项目源码按 [GNU AGPL v3](LICENSE) 发布。保留上游署名及许可。2026-12-26 的源码版调整了启动方式、模型加载、演示配置和界面，提供独立演示模式和 Windows 启动器构建脚本。原始离线包中的许可见 [app/LICENSE](app/LICENSE)。

RADIUS project source is distributed under [GNU AGPL v3](LICENSE). Upstream notices and licenses apply to their respective components. The 2026-12-26 source edition changes startup, checkpoint loading, demo configuration and the UI. It adds a standalone demo and a Windows launcher build script. The original bundle license is preserved in [app/LICENSE](app/LICENSE).

修改并通过网络提供 AGPL 程序时，应按第 13 条向远程用户明确提供对应版本的完整源码。分发可执行文件时遵守第 6 条。界面的源码链接指向本仓库，修改后部署时请更新为实际运行版本的地址。

When users interact remotely with a modified AGPL program, Section 13 requires a prominent offer of the corresponding source for that version. Follow Section 6 when distributing binaries. Update the interface source link to the exact deployed version when publishing a modified build.

## 代码 / Code

| 来源 / Source | 范围与许可 / Scope and license |
| --- | --- |
| [Construction-Hazard-Detection](https://github.com/yihong1120/Construction-Hazard-Detection) | 离线包列出的基础项目 / Base project credited in the supplied bundle. [AGPL-3.0](app/LICENSE) |
| [YOLO26-plate](https://github.com/we0091234/yolo26-plate/tree/72fdaaf8b6b16115fa697f4c7f1bb101a34ae0c5) | OCR 网络、解码及双层车牌处理 / OCR network, decoding and double-row processing. [AGPL-3.0](app/third_party/yolo26_plate/LICENSE) · [Changes](app/third_party/yolo26_plate/NOTICE.md) |
| [Leaflet 1.9.4](https://leafletjs.com/) | 本地地图渲染 / Local map rendering. [BSD-2-Clause](web/vendor/leaflet/LICENSE) |
| [Ultralytics](https://www.ultralytics.com/license) | 视觉模式依赖 / Vision dependency. AGPL-3.0 or separately licensed enterprise use |
| [GeoCalib](https://github.com/cvg/GeoCalib) | Alexander Veicht, Paul-Edouard Sarlin, Philipp Lindenberger and Marc Pollefeys. [Apache-2.0 code](docs/licenses/GeoCalib-LICENSE) · [CC BY 4.0 weights](docs/licenses/GeoCalib-LICENSE-WEIGHTS) |
| [Traccar 6.17.0](https://github.com/traccar/traccar/releases/tag/v6.17.0) | 可选 GPS 接收器 / Optional GPS receiver. Apache-2.0 |
| [Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct) | 可选装载模型 / Optional load model. Apache-2.0 |

## 独立素材 / Separate assets

公开仓库只提供源码、依赖声明和虚构场地。模型、训练数据、地图、样片、可执行文件与运行环境由使用者另行准备。依赖和素材各自的许可独立适用。

The public checkout provides source, dependency declarations and a fictional site. Users supply models, training data, maps, footage, binaries and runtimes separately. Each dependency and asset retains its own terms.

- [CIS-Dataset](https://github.com/XZ-YAN/CIS-Dataset) 标注为 [CC BY-NC 4.0](docs/CIS-Dataset-LICENSE.txt)。该许可限制商业使用。训练权重的使用和分发权限须根据实际来源、训练条件和授权单独核实。The dataset is marked CC BY-NC 4.0. Check the rights to use and distribute any trained checkpoint separately.
- 车牌权重、现场影像和底图须核对各自的使用条件与署名要求。Verify the terms and attribution requirements for plate weights, site footage and map imagery.
- 项目名称和第三方名称用于标识来源。Project and third-party names identify their respective sources.
