# OrderMori 1.4.0 发布准备

2026-12-19（香港时间）· iOS 1.4.0（Build 5）· SQLite v21 · Backup Manifest v1

功能验收基线为 `cac9e73c65b81c0a69bb6103011079f03a521902`。EAS 历史最高为 1.3.0 Build 4，用户已在 App Store Connect 全部上传状态中确认 Build 5 未使用且未在处理。版本号来自本地配置，自动递增关闭。最终构建源码以 EAS 实际记录为准。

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

## 本地验证

- Node.js 22.13.0 下 `npm test` 通过 836/836，无跳过。类型检查、ESLint 及 Git 差异检查通过。
- Expo 生产配置解析为 `com.zhushunli.ordermori`、1.4.0、Build 5。仅同步根包版本，依赖及锁定版本未变。
- `python3 legal-site/verify.py` 通过 7 页静态检查。线上页面及原生构建尚未验证。

## TestFlight

用户提交发布准备文件后，核对工作区及待构建提交。如期间有新上传，先重查 Build 编号。使用 Node.js 22.13.0。以下命令分开执行，构建成功后才把占位符换成本次 EAS Build ID。

```sh
eas build --platform ios --profile production
eas submit --platform ios --profile production --id <EAS_BUILD_ID>
```

## iPhone 最终验收

使用独立测试数据。覆盖升级前另存并核对 1.3.0 完整备份，保留原件。

- [ ] 从 1.3.0 (4) 覆盖升级至 1.4.0 (5)。检查旧订单、到货、内部备注、历史 PNG、付款快照、额度和四个分页。切换繁中与英文，检查小屏、键盘及返回导航。
- [ ] 同名客户不自动关联。客户改名后旧订单买家不变。确认符合条件的取消单可恢复或移除，额度不变。曾付款后纠正的订单仍受永久锁保护。
- [ ] 逐一核对 HKD、CNY、TWD、JPY、KRW 精度和独立余额。验证收取、退回、冲正及连续点击。草稿不扣款。用 HK$100 订单抵扣 HK$40，确认付款链接、消息及 PNG 只要求 HK$60，且不泄露完整余额、内部备注或成本。全额抵扣后无收款请求。
- [ ] 部分抵扣后纠正误标收款不重复扣减。分别验证未结清取消、已结清整单退款，预付款只返还一次，外部退款分开记录。
- [ ] 缺失成本不显示利润。填零后可计算。HK$100 销售、HK$40 商品成本及 HK$10 运费应得 HK$50 利润。验证香港日期区间、跨月退款及待补成本筛选。
- [ ] 在隔离环境验证 v16 旧备份与 v21 完整往返，核对客户、流水、抵扣、成本、媒体及额度。取消覆盖后数据不变。缺少已确认预付款流水、付款或退款证据冲突时拒绝还原。旧版不能读取 v21 备份。
- [ ] 检查 Free 每月 15 张额度、通知署名、TestFlight 沙盒 Pro 购买与恢复及移除署名。两种方案均可使用新增功能。

## 发布待办

- 双语私隐政策保留首次生效日，最近更新日暂用 2026-12-19。若公开日期不同，部署前同步修改两页。部署后核对双语政策、技术支援、页面链接与 App 内入口。
- 记录 EAS Build ID、实际源码 SHA、上传及 TestFlight 验收结果、网站部署日期、审核与上线状态。以上尚未执行。
