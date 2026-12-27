# OrderMori 1.5.0 发布归档

2026-12-27 09:10:15（香港时间）上线 · iOS 1.5.0（Build 6）· SQLite v23 · Backup Manifest v1

## 发布证据

以下时间均为香港时间。

- [EAS 生产构建](https://expo.dev/accounts/homeypaw/projects/ordermori/builds/b64a1e79-e43d-4dee-bfe0-0663f02636b9) `b64a1e79-e43d-4dee-bfe0-0663f02636b9`，iOS / production / STORE，1.5.0（6），2026-12-26 20:16:49 创建，20:24:03 完成，FINISHED。
- 用户确认 TestFlight 真机验收通过。App Store Connect 提交截图显示 2026-12-26 20:41 提交 1.5.0（6），提交 ID 为 `ea042ede-efcd-4ddd-bb43-86ec49cba5f7`。版本和构建号与 EAS 一致。
- 用户确认 Apple 审核通过并上线。[香港区 Apple Lookup](https://itunes.apple.com/lookup?id=6828760365&country=hk) 返回 `com.zhushunli.ordermori`、1.5.0 和 `2026-12-27T01:10:15Z`。这是版本发布时间，未单独核实审核通过时刻。

## 构建与归档提交

- Actual Build Source SHA（EAS gitCommitHash）为 `84ba9cb6c2f0360f790954e8e7d05089f254dbf5`，与归档前 develop 一致。该提交已含 1.5.0（6）配置。未取得上传当时的工作区清洁证明。
- 归档仅更新本文件与 `docs/RELEASES.md`。Release Closure SHA 以归档后执行 `git rev-parse 'v1.5.0^{commit}'` 的结果为准。检查 `git diff --name-only 84ba9cb v1.5.0` 应仅列出上述两份文档。

## 此版本的新功能 · 繁體中文（香港）

- 回頭客再落單？複製舊訂單，核對商品和金額後即可開新單。多份草稿讓你隨時切換，稍後再繼續。
- 新增 PayPal 收款選項。每張訂單可貼上專屬收款連結，到賬後再手動確認。
- 在訂單記錄收件資料、物流公司和運單號碼，也可用運單號碼搜尋訂單。
- 登記發貨後，可預覽、複製或分享發貨通知，毋須逐次輸入運單號碼。
- 精簡備份與還原頁面，並可在「設定」重看新功能介紹。

## What’s New · English

- Taking a repeat order? Duplicate a past order, review the items and prices, and save it as a new order. Keep multiple drafts and switch between them anytime.
- Choose PayPal, paste a payment link for each order and confirm payment manually once it arrives.
- Save recipient details, the carrier and tracking number with an order. Search by tracking number to find it again.
- Once an order is marked as shipped, preview, copy or share a shipping notice without retyping the tracking number.
- Enjoy a simpler backup and restore screen and revisit What’s New in Settings.

## 发布准备时的本地验证

- 功能验收截至 OM-150-A6，用户已确认。备份入口仅保留在设置中，无首页提醒。
- npm test 通过 877/877，跳过 0。npm run typecheck、npm run lint、git diff --check 通过。
- 生产 Expo 配置解析为 1.5.0（6），已核对项目、Bundle ID 和双语网站地址。未调整依赖、数据库、备份格式、免费额度或 Pro 权益。
- 繁中及英文私隐政策和技术支持已在本地更新。python3 legal-site/verify.py 通过 7 页静态校验。归档时逐一比对线上 /privacy/、/support/、/en/privacy/、/en/support/，四个页面的 HTML 均与构建提交中的文件一致。

## iPhone 最终验收清单

1. 用测试数据从 1.4.0（5）升级，检查历史订单、旧草稿、客户余额、付款快照和 Pro 权益。切换繁中和英文，检查新功能介绍及设置重看。
2. 复制订单并切换多份草稿，重启后继续，确认不沿用旧付款链接、抵扣或物流资料。草稿不扣余额或额度，正式开单只计一次。
3. 核对五币种精度、PayPal 链接与预付款抵扣后的应付额，确认手动收款、全额抵扣、整单退款和财务锁正常。
4. 编辑物流、复制和搜索运单号，登记发货后预览、复制和分享双语通知，核对不含收件资料、成本、内部备注或付款链接。
5. 在隔离测试设备验证旧备份升级及 v23 完整还原，检查物流、草稿、媒体和额度。取消覆盖应保留现状，付款、退款及预付款证据冲突必须阻止还原。核对 Free 额度与 Pro 恢复购买。
