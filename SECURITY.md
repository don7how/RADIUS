# 隐私与安全 / Privacy and security

## 报告问题 / Reporting

请通过 [GitHub 私密漏洞报告](https://github.com/don7how/RADIUS/security/advisories/new) 提交安全问题，附版本、影响范围和使用虚构数据的复现步骤。若私密入口不可用，请在公开 Issue 中仅请求私下联系。请勿上传实际车牌、定位、凭据、数据库、截图或原始日志。

Use [private vulnerability reporting](https://github.com/don7how/RADIUS/security/advisories/new) with the revision, impact and reproduction steps using synthetic data. If unavailable, request a private contact in a public issue without details. Keep real plates, locations, credentials, databases, screenshots and logs private.

## 本地数据 / Local data

- 工作台仅供可信本机账户使用。HTTP 监听 `127.0.0.1`，普通查询没有用户级登录。保持回环监听，避免公开端口和反向代理。The console trusts the local machine. HTTP binds to loopback and ordinary reads lack per-user authentication. Keep it off public networks and reverse proxies.
- `--data` 下的 `fleet/visits.sqlite3` 可保存车牌、车次、设备绑定和车牌裁图。GPS 目录保存设备状态、轨迹、告警及转发令牌。日志和浏览器标定也可能暴露现场信息。The ledger can store plates, visits, bindings and plate crops. The GPS directory holds device state, tracks, alerts and forwarding credentials. Logs and browser calibration can reveal site details.
- 事先确认处理依据、告知要求和使用权限。限定采集范围，限制目录及备份访问，设定保留期并按期清理。关闭工作台后再备份或迁移。Confirm authority and notice obligations before collecting data. Limit collection and access, set a retention period, and remove expired records and backups. Stop the console before copying data.
- `gps/ingest.token` 和 `gps/traccar-local.xml` 都含敏感信息。泄露时停止接收器，轮换令牌并更新转发配置。Keep both files private. If exposed, stop the receiver, rotate the token and update forwarding configuration.
- 服务地址可手动修改。只使用可信地址，避免把图像或凭据发往第三方。Use trusted endpoints only. Changing the service URL can send frames or credentials to another host.
