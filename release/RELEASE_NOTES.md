# dsh-peak-meter v0.1.0

首个编译发布版。

## 包含

- 左下角峰谷徽标：`● 高峰 02:13 · ¥0.0182 · 总¥2.222`
- 北京时间高峰/空闲自动切换，空闲价为高峰价 50%
- 周一至周五 `09:00–12:00`、`14:00–18:00` 高峰；周末、法定节假日、调休上班日为空闲
- 官方人民币 token 牌价计费，今日花费 + 累计花费
- 桌面端 / `dsh web` 双端；30 秒轮询 + 本地 1 秒倒计时
- 编译产物：`dist/index.js`、`dist/client.js`、`dist/core.js`

## 安装

```bash
dsh plugin --profile web add ./dsh-peak-meter-0.1.0.tgz
```

桌面端和 `dsh web` 是两个独立 profile，需要分别安装，安装后重启 DSH。

## 校验

Release 附件包含 `SHA256SUMS.txt`，下载后执行：

```bash
sha256sum -c SHA256SUMS.txt
```

## 说明

- 账本从插件首次运行开始记录，不回填安装前历史会话。
- 节假日数据缓存 7 天，每 24 小时尝试刷新；离线时使用包内兜底数据。
