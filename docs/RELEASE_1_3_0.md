# OrderMori 1.3.0 发布准备

2026-12-15（香港时间）· iOS 1.3.0（Build 4）· SQLite v16 · Backup Manifest v1

A3 功能基线为 `e67d5c7`。EAS 的 iOS 历史显示 Build 1 至 3，用户已在 App Store Connect 的全部上传状态中确认 Build 4 未使用且未在处理。生产配置读取本地版本号，自动递增关闭。实际构建来源及上线日期待发布时记录。

## 此版本的新功能 · 繁體中文（香港）

- 團購、預購或代購時，可逐項標記「未到貨」、「已到貨」或「斷貨」，一眼看清每張訂單的到貨進度。
- 按到貨狀態篩選訂單，或一次將所有「未到貨」商品標記為「已到貨」。斷貨及未追蹤的商品維持不變。
- 在訂單詳情快速記下店主內部備註。客人的付款訊息及通知圖片不會顯示這些備註。
- 還原備份前，可先查看將被刪除或覆寫的到貨紀錄、內部備註及追蹤設定數量。

## What’s New · English

- Managing group buys, preorders or shopping requests? Mark each item as pending, arrived or out of stock and see progress by order.
- Filter orders by arrival status or mark all pending items as arrived in one step. Out-of-stock and untracked items stay unchanged.
- Add internal notes right on the order. Customers won’t see them in payment messages or notice images.
- Before restoring a backup, see how many arrival records, internal notes and tracking settings would be deleted or overwritten.

## 本地验证

- Node.js 22.13.0 下 `npm test` 通过 749/749，无跳过。原测试全部保留。覆盖历史升级、永久财务锁、通知隐私、备份恢复、五币种及 Pro 权益。
- `npm run typecheck`、`npm run lint`、`git diff --check` 通过。生产 Expo 配置解析为 `com.zhushunli.ordermori`、1.3.0、Build 4。
- `python3 legal-site/verify.py` 通过 7 页静态检查。双语私隐政策保留首次生效日，最近更新日暂填 2026-12-15。若公开日期不同，部署前同步两页日期。部署后核对两种语言的私隐政策、技术支援及相互链接。

## TestFlight

在已核对的发布提交上执行。若期间有其他上传，先重查编号。以下两步分别执行，提交时将占位符换成本次成功构建的 EAS Build ID。

```sh
eas build --platform ios --profile production
eas submit --platform ios --profile production --id <EAS_BUILD_ID>
```

记录构建 ID、实际源码 SHA、构建及上传结果、TestFlight 真机结果、网站部署日期和 App Store 发布日期。当前均未执行。

## iPhone 最终验收

使用隔离测试资料，升级前保存并核对 1.2.0 完整备份。

- [ ] 直接覆盖升级至 1.3.0 (4)。历史订单、付款快照、通知图片及额度保留。追踪默认关闭，开启后旧单仍未追踪，新单按品项计数。
- [ ] 中英文分别检查搜索与筛选、混合状态、批量确认、关闭再开启。断货不改金额、不退款。已完成订单更正需确认，退款单到货只读，作废单全部只读。曾付款订单纠正后财务锁仍有效。
- [ ] 保存、编辑、清空内部备注。检查两种语言的通知 PNG、分享、付款讯息和链接均无内部备注。历史通知不变。
- [ ] 用测试数据验证 v15 旧备份覆盖数量及取消、v16 往返还原、媒体和额度保留。确认与本机付款或退款证据冲突的备份仍被拒绝。
- [ ] 逐一核对 HKD、CNY、TWD、JPY、KRW 的金额、精度及通知。验证 Free 额度和署名、TestFlight 沙盒 Pro 购买与恢复、移除署名。两个方案均可使用到货及备注。
