# dsh-peak-meter

DeepSeek Harness（DSH）桌面端 / `dsh web` 左下角常驻一行峰谷时段与人民币 token 花费：

```text
● 高峰 02:13 · ¥0.0182 · 总¥2.222
```

- 高峰为红色，空闲为绿色；倒计时结束自动切换，无需刷新页面。
- 默认显示今日花费，同时保留从插件首次运行起累计的总花费。
- 不点击、不展开，不显示价格表、明细或刷新按钮。

## 时段规则

全部按北京时间（UTC+8）：

- 高峰：周一至周五 `09:00–12:00`、`14:00–18:00`，且当天不是中国法定节假日。
- 空闲：其余所有时段，包括周末、法定节假日全天；调休上班日也按空闲处理。
- 节假日数据每 24 小时尝试刷新一次，磁盘缓存 7 天；网络不可用时使用包内 `assets/holiday-fallback.json`。

## 计价

按官方人民币牌价，单位：元 / 百万 tokens。空闲价 = 高峰价的 50%。

| 模型 | 时段 | 缓存命中 | 缓存未命中 | 输出 |
| --- | --- | ---: | ---: | ---: |
| Flash | 高峰 | 0.04 | 2 | 8 |
| Flash | 空闲 | 0.02 | 1 | 4 |
| Pro | 高峰 | 0.30 | 9 | 27 |
| Pro | 空闲 | 0.15 | 4.5 | 13.5 |

价格来源：<https://api-docs.deepseek.com/zh-cn/quick_start/pricing/>

计价口径：

- 输入、缓存读取、缓存写入、输出分别计价；缓存写入按缓存未命中价。
- 输出 token 取 `max(outputTokens, reasoningTokens)`。
- 模型名包含 `flash` 归为 Flash，包含 `pro` 归为 Pro；未知模型只记录 token，成本记 0。
- 每条请求按 `step/start` 的北京时间归属峰谷，而不是按消息完成时间。

## 安装

仓库只包含源码，不包含 `dist/`、tgz 或本机安装副本。构建后按 DSH 插件方式安装：

```bash
dsh plugin --profile web add github:xiaosesi/dsh-peak-meter
```

桌面端和 `dsh web` 是两个独立 profile，需要分别安装。安装后重启 DSH。

## 目录

```text
src/core.js       纯北京时间/峰谷/计价/格式化逻辑
src/index.js      宿主半：节假日、JSONL 账本、session/event、POST 状态路由
src/client.js     客户端半：sidebar.footer.action 徽标、30s 轮询、1s 倒计时
assets/           节假日兜底数据
dsh-plugin.json   DSH Community v0.15 宿主清单
cordis.patch.yml  bundle 插入行
test/             纯逻辑单元测试
```

## 数据

- 账本：`$DSH_HOME/storages/dsh-peak-meter/ledger/<profile>-<pid>.jsonl`
- 节假日缓存：`$DSH_HOME/cache/dsh-peak-meter/holiday/<year>.json`
- 账本从插件首次运行开始记录，不回填安装前的历史会话。

## 测试

```bash
npm test
```
