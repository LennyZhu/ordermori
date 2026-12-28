# OrderMori 发布记录

## 1.6.0 · 发布准备

2026-12-28（香港时间）准备 iOS **1.6.0（Build 7）**。支持团购与代购批次、商品规格、采购汇总、批次到货和收支、可发货筛选、订单与到货通知。SQLite v26，Backup Manifest v1。自动化测试 960/960 通过。待构建、TestFlight 验收、送审及发布。

[双语更新说明、验证与发布清单](RELEASE_1_6_0.md)

## 1.5.0 · 已上线

2026-12-27 09:10:15（香港时间）[香港 App Store](https://apps.apple.com/hk/app/id6828760365) 正式上线 **1.5.0（Build 6）**。新增 PayPal 逐单收款链接、新功能介绍、复制订单、多份草稿、物流资料与发货通知，精简备份页面。SQLite v23，Backup Manifest v1。自动化测试 877/877 通过。TestFlight 真机验收通过，Apple 审核通过。

EAS 生产构建记录的提交为 `84ba9cb`，发布归档提交以附注标签 `v1.5.0` 的目标为准。

[双语更新说明、验证与归档清单](RELEASE_1_5_0.md)

## 1.4.0 · 已上线

2026-12-20 04:23:37（香港时间）正式上线 **1.4.0（Build 5）**。[香港 App Store](https://apps.apple.com/hk/app/id6828760365) 已核对版本和发布时间。App Store Connect 提交截图确认为 1.4.0 (5)。

- EAS Build `696e6eee-4adb-49b1-b37d-f4f89ecfe7cf` 记录的 Git HEAD 为 `cac9e73`，当时提交内仍是 1.3.0 (4)。后续 `e477636` 记录了与构建一致的版本配置，业务源码未变。完整上传工作区无法由该 HEAD 单独复现。
- 归档提交由附注标签 `v1.4.0` 指定，详见[构建证据、差异及归档方式](RELEASE_1_4_0.md)。

- 四个分页，客户档案、五币种预付款及订单抵扣、取消订单恢复与移除、直接成本与按日期区间统计的经营概况。Free 和 Pro 权益不变。
- SQLite v21，Backup Manifest v1。未加密完整备份包含客户、流水、抵扣及成本。缺少本机已确认的预付款流水或财务证据冲突时拒绝还原。
- 本地回归 **836/836 PASS**，类型、ESLint、差异检查、生产配置解析及网站静态检查通过。TestFlight 逐项记录与网站部署时间未独立核实。

## 1.3.0 · A4 发布准备

2026-12-15（香港时间）准备 **1.3.0（Build 4）**。EAS 历史最高为 Build 3，用户已核实 App Store Connect 未使用 Build 4，亦无处理中的记录。

- 新增按品项追踪到货、筛选、批量到货、店主内部备注，以及还原前的管理数据覆盖确认。追踪默认关闭，历史订单不自动回填。Free 与 Pro 均可使用。
- SQLite v16，Backup Manifest v1。完整备份包含内部备注且未加密。旧版 1.2.0 无法导入 v16 备份。永久财务证据冲突仍拒绝还原。
- 本地回归 **749/749 PASS**，类型、Lint、Git 差异及网站静态检查通过。构建、上传、真机验收、网站部署与上架待完成。详见[双语更新说明与验收清单](RELEASE_1_3_0.md)。

## 1.2.0 · Phase 2A 发布准备

基于 B4-R1 提交 `0c9ac5bb477296b74148576a98acd527df2ab7f6`。B4-R2 与 B4 整体通过。功能范围包括通用付款链接、五币种订单和常用商品、双语通知及复制、独立设置和跨备份永久财务证据。起始与最终主机自动化均为 **707/707 PASS**。B4-R1 的生产路径专项为 **27/27 PASS**，用户已完成核心模拟器人工验收 **10/10 PASS**。

- 正式候选为 **1.2.0 (Build 3)**。2026-12-03（香港时间），用户提供 App Store Connect → OrderMori → TestFlight → iOS 构建版本 → 构建版本上传的截图核实结果，筛选为「所有状态」。1.0.0 Build 1 于 2026-10-30 完成，1.1.0 Build 2 于 2026-11-24 完成，未见 Build 3 已使用或正在处理。结果与此前 EAS iOS 构建历史一致。Phase 2A-1 配置已完成，确认标记为 `true`，原生产安全检查继续生效。
- SQLite v15 增加本机永久财务证据账本。Manifest 保持 v1。正式版 1.1.0 已在隔离测试若干还原路径中复现付款历史及永久锁回退。1.2.0 的单次和连续恢复专项通过，完整缺锁 v10/v11 ZIP 回归已固化并通过。原 1.1.0 测试缺口状态和补测证据保留在下方。
- 保留 B4-R2 的锁定依赖。Expo Doctor 19/20 的唯一失败为 SDK 推荐版本差异，依赖树、peer 和 Apple autolinking 已通过检查。生产候选需使用干净生成的 iOS 工程。EAS 上传范围检查未包含本机 iOS 工程文件、Pods 或本地签名配置。隔离 prebuild 与原生模块清单已验证 `ExpoClipboard 58.0.4` 参与解析及 `ClipboardModule` 生成，最终候选仍须验收真实注册与复制。
- [App Store 双语发布文案、英文审核备注、截图规划及 Phase 2B 验收](RELEASE_1_2_0.md) 已准备。官方繁中及英文隐私政策与技术支援网站计划于 **2026-12-03（香港时间）**更新。两份隐私政策保留 2026-10-30 首次生效日，最近更新日按计划设为 2026-12-03。如实际公开日期改变，部署前同步更新两份政策的最近更新日。
- 网站公开状态待验证。部署成功后，补记香港时间的实际公开日期、Vercel 生产部署链接或 ID，以及四个公开页面的核对结果。支援页继续提供 [1.1.0 双语旧备份风险提示](RELEASE_1_2_0.md#110-舊備份提示)，1.2.0 的说明按版本标注。
- Phase 2A 发布准备通过，可进入 Phase 2B 候选构建与原生验收。网站更新与 App Store 上架分别记录。

## 1.1.0

状态：发布配置已确认。候选版本为 **1.1.0 (Build 2)**。用户已核对 App Store Connect 和 EAS 构建记录，确认 Build 2 未被使用。功能源码基线为 `490eb883647f2c1e5f51a30affc882bcfd7c1480`。

### App Store「此版本的新功能」

**繁體中文（香港）**

- 新增 AlipayHK 支付寶香港及 WeChat Pay HK 微信支付香港。可匯入商家自行取得的官方收款碼，並選填收款人名稱。
- 兩款付款通知模板均支援以繁體中文或英文顯示新增收款方式。
- 加強備份還原的資料檢查及歷史訂單的永久財務鎖保護。

**English**

- Added AlipayHK and WeChat Pay HK. Import an official collection QR code from your payment provider and add a payee name if you wish.
- Both payment notice templates support the new methods in Traditional Chinese and English.
- Improved backup restore checks and protection for permanently locked historical orders.

### 资料兼容性与验收

- 五种收款方式均向 Free 与 Pro 开放。Free 额度及 Lifetime Pro 权益沿用现有规则。
- SQLite v11 向前兼容 v10；归档继续使用 Manifest v1。1.1.0 可导入合法的 1.0.0 v10 ZIP。1.0.0 会拒绝超出其支持范围的 v11 备份。
- Phase 1E-R1／R1V／R2 的历史发布状态为 **CLOSED WITH ACCEPTED TEST GAP**。1.1.0 发布时接受了完整缺锁 v10/v11 ZIP 专项验证未执行的风险。当时通过了缺锁 SQLite 校验、活跃数据库的财务写入防御、锁时间不一致的完整 ZIP 拒绝，以及合法 v10/v11 ZIP 恢复。
- 1.2.0 B4-R1 补测状态为 **CLOSED — HOST REGRESSION PASSED**。`tests/financial-lock-restore.test.mjs` 固化了两组完整缺锁 ZIP 测试。两组归档均含付款后纠正误标的历史、有效的 v10 或 v11 数据库结构及媒体文件，测试刻意省略永久锁。生产选择与校验入口在替换前拒绝两个归档，测试验证目标订单、付款账本、额度、PNG 字节和媒体根指针保持原样。主机测试使用真实 SQLite 和 ZIP，iOS 原生验收另列。
- 1.2.0 B4-R1 在隔离目录审计正式 1.1.0 提交 `c5e69114801933d37a8dc8dd37010bdf50ebfd03`。单次还原付款前 ZIP，以及先还原缺单 ZIP 再导入付款前 ZIP，均可抹去同一订单的付款历史及永久锁，并允许改价后生成正式付款通知。此问题与上述缺锁归档的结构一致性验证独立。1.2.0 B4-R1 的 v15 账本保护本机已经观察到的证据，并随新备份保存。
- Phase 1C 模拟器：用户确认 10/10 通过。Phase 2A 原生设备：用户确认 18/18 通过，包括原位升级、两种新增收款方式、八组 PNG 输出与扫码、动态字体与图片比例、相簿和分享、v10 导入与 v11 导出恢复、异常备份拒绝、重启持久化、财务锁、Free 与 Lifetime Pro。目前无法从可获取记录将这次验收与具体构建 ID 或源码 SHA 绑定。
- Apple Review 提交门槛：用正式 TestFlight 候选构建完成原生验收，再记录实际 Git SHA、EAS Build ID、App Version、iOS Build Number 和验收结论。
- App 内隐私与支援沿用四个已配置的 HTTPS 地址。1.1.0 双语站点计划于 2026-11-24 公开（香港时间）；若实际部署日期变化，须同步更新两份隐私政策的最近更新日期。

## 1.0.0

iOS 已发布，Build 1。`v1.0.0` 指向 `8683649feac6a52eb776384ac2e01e7cd9e77376`。发布版的 SQLite Schema 为 v10，备份格式为 Manifest v1。
