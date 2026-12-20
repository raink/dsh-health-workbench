# 30 天合成演示数据

这套数据完全由 `scripts/generate-demo-data.mjs` 生成，**不包含任何真实健康数据**，只用于界面截图和演示。

- 日期：2026-11-20 至 2026-12-19，共 30 天
- 指标：步数、睡眠、静息心率、HRV、活动能量、锻炼分钟、体重、最大摄氧量
- 来源：Apple Watch、iPhone（iPhone 只有步数）
- 训练：13 次，包含户外跑步、力量训练和户外步行
- 档案：42 岁女性、165 cm，用来演示 40–59 岁档的首屏和参考基线
- 最近 3 天刻意设置了睡眠减少、静息心率升高、HRV 降低，方便演示「关注变化」区域

## 安全预览

不要把真实健康数据目录直接用「迁移并切换」指向这里（那会把真实 `health.json` / `layout.json` 移走）。可以在一个装有本插件的独立测试 profile 里把环境变量 `HEALTH_WORKBENCH_DATA_DIR` 指向这个目录后启动；或者，在备份真实数据后，临时把这里的 `health.json` 和 `layout.json` 复制到健康数据目录，截完图再恢复。

## 重新生成

```sh
node scripts/generate-demo-data.mjs --end 2026-12-19
```

不传 `--end` 时会以昨天为结束日。输出写入 `examples/demo-30d/`，会替换这里的 `health.json` 和 `layout.json`。数据的随机序列固定，只有 `importedAt` 等时间戳会随运行时间变化。
