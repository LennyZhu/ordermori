# OrderMori 1.4.0 发布归档

iOS 1.4.0（Build 5）· SQLite v21 · Backup Manifest v1 · `com.zhushunli.ordermori`

## 发布证据

- 2026-12-19 22:59:08 至 23:04:56（香港时间），[EAS Build 696e6eee-4adb-49b1-b37d-f4f89ecfe7cf](https://expo.dev/accounts/homeypaw/projects/ordermori/builds/696e6eee-4adb-49b1-b37d-f4f89ecfe7cf) 完成。项目 `@homeypaw/ordermori`，IOS / production / STORE / FINISHED。查询时仅有一条 1.4.0 (5) 构建。
- App Store Connect 截图显示 2026-12-19 23:54 提交 1.4.0 (5)，提交 ID `8713f07c-718a-4474-9be3-daa15c234875`。截图记录的是等待审核阶段。用户后续确认审核通过并上线。版本和 Build 与 EAS 唯一候选一致，未独立比对上传文件。
- [Apple 香港区查询](https://itunes.apple.com/lookup?bundleId=com.zhushunli.ordermori&country=hk) 返回 [App 6828760365](https://apps.apple.com/hk/app/id6828760365)、版本 1.4.0、`currentVersionReleaseDate=2026-12-19T20:23:37Z`，即香港时间 **2026-12-20 04:23:37**。审核通过的具体时刻未核实。

## 构建与归档提交

- **Actual Build Source SHA（EAS 记录的 Git HEAD）** 为 `cac9e73c65b81c0a69bb6103011079f03a521902`，来自 EAS 列表及构建详情的 `gitCommitHash`。该提交内的版本配置仍为 1.3.0 (4)，与 EAS 实际版本不一致。可能包含尚未提交的本地版本改动，无法证明构建工作区干净或完整上传内容与任一 Git 树逐文件相同。
- **发布准备提交** 为 `e4776362c0811eb480ed4e7cb6a4a4f7d7701649`，提交时间为 2026-12-19 23:09:13（香港时间），晚于构建完成。两提交间仅变更根包版本、锁文件根包版本、iOS Build、两份发布文档和四份网站页面。应用源码、测试、迁移及依赖版本均未变化。
- **Release Closure SHA** 取本次文档归档提交。创建附注标签后用 `git rev-parse 'v1.4.0^{commit}'` 读取。标签指向含 1.4.0 (5) 配置及发布证据的归档提交，标签说明保留 EAS Build ID 和原始 HEAD。后续版本应先提交版本配置并确认工作区干净，再启动构建。

## 此版本的新功能 · 繁體中文（香港）

- 新增「客戶」及「經營」分頁，方便查閱客戶的歷史訂單、預付款結餘及交易紀錄。
- 開單時可用同幣種預付款抵扣部分或全部金額。付款通知清楚列出訂單總額、抵扣額及尚需支付的金額。
- 記錄商品成本及實際運費，查看每張訂單的利潤。按日期及貨幣查看淨銷售額、退款與利潤，快速找出待補成本的訂單。
- 可恢復或移除符合條件的已取消訂單。加強備份還原檢查，避免舊備份覆蓋已確認的預付款交易。

## What’s New · English

- New Customers and Business tabs make it easier to find past orders, prepayment balances and transaction history.
- Apply same-currency prepayments to part or all of a new order. Payment requests show the order total, credit applied and amount still due.
- Record item and shipping costs to see profit per order. Review net sales, refunds and profit by date range and currency, and find orders missing costs.
- Restore or remove eligible cancelled orders. Stronger restore checks protect confirmed prepayment transactions from older backups.

## 发布准备时的本地验证

- Node.js 22.13.0 下 `npm test` 通过 836/836，无跳过。类型检查、ESLint 及 Git 差异检查通过。
- Expo 生产配置解析为 `com.zhushunli.ordermori`、1.4.0、Build 5。仅同步根包版本，依赖及锁定版本未变。
- `python3 legal-site/verify.py` 通过 7 页静态检查。该项检查仅覆盖本地静态文件。

## 验收与网站记录

功能及 UI 已由用户验收。以下清单保留供查证，未取得本次 TestFlight 逐项结果。双语私隐政策源码最近更新日为 2026-12-19，网站生产部署时间及部署 ID 未核实。

## iPhone 最终验收

使用独立测试数据。覆盖升级前另存并核对 1.3.0 完整备份，保留原件。

- [ ] 从 1.3.0 (4) 覆盖升级至 1.4.0 (5)。检查旧订单、到货、内部备注、历史 PNG、付款快照、额度和四个分页。切换繁中与英文，检查小屏、键盘及返回导航。
- [ ] 同名客户不自动关联。客户改名后旧订单买家不变。确认符合条件的取消单可恢复或移除，额度不变。曾付款后纠正的订单仍受永久锁保护。
- [ ] 逐一核对 HKD、CNY、TWD、JPY、KRW 精度和独立余额。验证收取、退回、冲正及连续点击。草稿不扣款。用 HK$100 订单抵扣 HK$40，确认付款链接、消息及 PNG 只要求 HK$60，且不泄露完整余额、内部备注或成本。全额抵扣后无收款请求。
- [ ] 部分抵扣后纠正误标收款不重复扣减。分别验证未结清取消、已结清整单退款，预付款只返还一次，外部退款分开记录。
- [ ] 缺失成本不显示利润。填零后可计算。HK$100 销售、HK$40 商品成本及 HK$10 运费应得 HK$50 利润。验证香港日期区间、跨月退款及待补成本筛选。
- [ ] 在隔离环境验证 v16 旧备份与 v21 完整往返，核对客户、流水、抵扣、成本、媒体及额度。取消覆盖后数据不变。缺少已确认预付款流水、付款或退款证据冲突时拒绝还原。旧版不能读取 v21 备份。
- [ ] 检查 Free 每月 15 张额度、通知署名、TestFlight 沙盒 Pro 购买与恢复及移除署名。两种方案均可使用新增功能。
