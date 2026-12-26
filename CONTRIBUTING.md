# 贡献指南 / Contributing

先用 [演示模式](README.md) 复现问题。提交时说明受影响的工作台、Windows 和 Python 版本、操作步骤、预期结果及实际结果。界面、接口或文件路径变更时同步更新两种语言的文档。

Start with [demo mode](README.en.md). Include the affected station, Windows and Python versions, steps, expected behavior and observed behavior. Update both languages when changing the interface, API or file paths.

只提交有权按项目许可发布的代码。保留上游署名和许可，说明外部来源与修改。使用虚构车牌、设备号和坐标。提交前检查暂存文件，排除模型、数据、令牌和现场记录。

Contribute only material you can license under the project terms. Preserve upstream notices and describe sources and modifications. Use invented identifiers and coordinates. Review staged files for weights, data, tokens and operational records.

```powershell
.\.venv\Scripts\python.exe -m compileall -q app docs/desktop-source
.\.venv\Scripts\python.exe -m pip check
git diff --check
```

涉及前端时检查相关页面，涉及定位时运行模拟围栏演练。安全问题请按[私密报告流程](SECURITY.md)处理。

Check affected pages for UI changes and run a geofence drill for tracking changes. Follow the [private reporting process](SECURITY.md) for security issues.
