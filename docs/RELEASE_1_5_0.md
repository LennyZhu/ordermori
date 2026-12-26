# OrderMori 1.5.0 发布准备

2026-12-26（香港时间）· iOS 1.5.0（Build 6）· SQLite v23 · Backup Manifest v1

## 发布证据

- EAS 项目 @homeypaw/ordermori，Bundle ID 为 com.zhushunli.ordermori。准备时 EAS iOS 历史最高 Build 5，用户已在 App Store Connect 所有上传状态中确认 Build 6 未使用且未在处理。生产配置使用本地版本号，关闭自动递增。
- EAS Build ID、Actual Build Source SHA、构建起止时间及结果待实际构建后核对。构建前先提交发布变更，确认 `git status --porcelain` 无输出并保存 `git rev-parse HEAD`，与 EAS 记录比对。
- TestFlight 真机结果、Apple 提交 ID、审核及上线时间待记录。上线后核对实际版本和 Build，记录归档提交与构建提交的差异，Release Closure SHA 以最终 v1.5.0 标签指向的提交为准。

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
- 繁中及英文私隐政策和技术支持已在本地更新。python3 legal-site/verify.py 通过 7 页静态校验。部署及线上四个页面的显示、语言切换、路由与响应头待验证。

## 手动发布步骤

确认网站更新已部署并核对线上页面。提交发布准备变更后，在干净工作区核对构建编号及提交，运行以下命令。构建完成后核对产物，再指定该次构建 ID 上传 TestFlight。

```sh
git status --porcelain
git rev-parse HEAD
eas build --platform ios --profile production
```

上传命令为 `eas submit --platform ios --profile production --id <EAS_BUILD_ID>`，请替换为已核对的实际 ID。完成以下验收后再提交审核。

## iPhone 最终验收

1. 用测试数据从 1.4.0（5）升级，检查历史订单、旧草稿、客户余额、付款快照和 Pro 权益。切换繁中和英文，检查新功能介绍及设置重看。
2. 复制订单并切换多份草稿，重启后继续，确认不沿用旧付款链接、抵扣或物流资料。草稿不扣余额或额度，正式开单只计一次。
3. 核对五币种精度、PayPal 链接与预付款抵扣后的应付额，确认手动收款、全额抵扣、整单退款和财务锁正常。
4. 编辑物流、复制和搜索运单号，登记发货后预览、复制和分享双语通知，核对不含收件资料、成本、内部备注或付款链接。
5. 在隔离测试设备验证旧备份升级及 v23 完整还原，检查物流、草稿、媒体和额度。取消覆盖应保留现状，付款、退款及预付款证据冲突必须阻止还原。核对 Free 额度与 Pro 恢复购买。
