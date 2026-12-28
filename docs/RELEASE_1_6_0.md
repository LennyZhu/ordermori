# OrderMori 1.6.0 发布准备

2026-12-28（香港时间）· iOS 1.6.0（Build 7）· SQLite v26 · Backup Manifest v1

## 本地验证

- 功能基线为 develop 的 `114e2e4`（OM-160-A10）。准备时只读查询 EAS 的 6 条 iOS 构建记录，最高 Build 6。用户已核对 App Store Connect 所有上传状态，Build 7 未使用且未在处理。
- Expo production 配置解析为 1.6.0（7），项目 `@homeypaw/ordermori`，Bundle ID `com.zhushunli.ordermori`。构建号来自本地配置，未启用自动递增。
- npm test 960/960 通过，跳过 0。npm run typecheck、npm run lint、git diff --check 通过。无依赖、签名、免费额度或 Pro 权益调整。
- 新功能介绍使用独立的 1.6 已读标记。繁中与英文私隐政策、技术支持页面已更新，`python3 legal-site/verify.py` 通过 7 页静态检查。尚未部署或核验线上页面。
- v24 增加商品规格，v25 增加批次，v26 增加订单批次关联。旧版 App 无法读取 v26 备份。升级前建议另存 1.5.0 备份，在独立测试环境验证还原。
- 1.6.0 全新店铺默认开启商品到货追踪。升级沿用原设置，旧备份缺少追踪设置时保持关闭。历史订单不回填。

## 此版本的新功能 · 繁體中文（香港）

- 團購、代購可以分批管理了。設定截單及預計到貨日期，按商品和規格匯總採購數量，一鍵複製清單。
- 按規格批量標記到貨或斷貨，分享雙語到貨通知。用「可發貨／交付」找出已付款、齊貨而尚未交付的訂單。
- 在「批次收支」按貨幣查看每團的銷售額、成本和利潤。
- 未選收款方式也可分享「訂單通知」圖片，讓客人先核對商品、規格及金額。
- 精簡開單及訂單詳情頁，備份還原前也會提示批次關聯的變更。

## What’s New · English

- Organize group buys and shopping runs into batches. Set cutoff and expected arrival dates, then copy a shopping list grouped by product and variant.
- Mark items as arrived or out of stock by variant. Share arrival notices in English or Traditional Chinese. Use Ready to fulfil to find paid orders with all items in hand.
- See sales, costs and profit for each batch, separated by currency.
- Share an Order Summary image so customers can check items, variants and prices before you choose a payment method.
- Enjoy simpler order forms and details, and review changes to batch assignments before restoring a backup.

## 手动发布步骤

先检查工作区，提交发布准备改动并记录干净的构建提交。网站部署前确认 legal-site 关联 homeypaw/ordermori-site。以下命令由发布人分步执行。

```sh
npx vercel deploy --cwd legal-site --scope homeypaw --prod
eas build --platform ios --profile production
```

确认 EAS 构建完成，记录 Build ID、gitCommitHash、构建时间和状态。核对版本、构建号和源码后运行以下命令，交互选择刚完成的 1.6.0（7），上传至 App Store Connect。

```sh
eas submit --platform ios --profile production
```

## TestFlight 真机验收

1. 从 1.5.0（6）升级，确认历史商品、付款快照、草稿、客户余额和媒体保留。检查五个分页、首次介绍只弹一次、设置可重看及双语切换。
2. 另用新安装检查追踪默认开启，手动关闭并重启后保持关闭。建同名不同规格商品，分批开单，切换草稿，核对截单日期、采购数量和复制清单。核对未追踪、断货和已到货品项不被批量到货覆盖。
3. 未选收款方式时分享订单通知。测试部分及全部到货、断货、面交与寄送、可发货筛选。核对通知不含成本、内部备注、客户可用余额或付款链接。
4. 核对五币种、预付款部分与全额抵扣、PayPal、确认收款与退款、财务锁、缺失成本和批次收支。检查 Free 额度、Pro 恢复购买和图片署名。
5. 仅用隔离测试数据验证 v23 旧备份及 v26 完整还原。检查批次、规格、关联、媒体及额度。确认取消不写入，付款、退款和余额证据冲突不可绕过。
6. 核对四个线上网站页面、双语更新说明和 App Store Connect 所选构建，再提交审核。

## 上线后归档

待补实际 EAS Build ID、Actual Build Source SHA、TestFlight 验收结果、Apple 提交 ID、审核结果、上线时间与网站核验记录。Release Closure SHA 以归档后 `git rev-parse 'v1.6.0^{commit}'` 的结果为准。
