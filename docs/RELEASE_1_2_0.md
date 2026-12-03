# OrderMori 1.2.0 发布资料

正式候选为 **1.2.0 (Build 3)**，Phase 2A-1 配置已完成。2026-12-03（香港时间），用户提供的 App Store Connect「构建版本上传」截图核实结果覆盖「所有状态」。Build 1 和 2 已完成，Build 3 未见使用或处理中的记录，与此前 EAS iOS 构建历史一致。

繁中及英文文案供 App Store Connect 使用。官方双语隐私政策与技术支援网站计划于 **2026-12-03（香港时间）**更新。两份隐私政策的首次生效日为 2026-10-30，最近更新日按计划设为 2026-12-03。如实际公开日期改变，部署前同步更新两页的最近更新日。部署成功后，在[发布记录](RELEASES.md)补记实际公开日期、Vercel 生产部署链接或 ID，以及四个公开页面的核对结果。

## 1.1.0 舊備份提示

可将下列提示分别加入现行繁中及英文支援页。文案独立适用于 1.1.0，可在 1.2.0 上线前公开。

**繁體中文（香港）**

**OrderMori 1.1.0 舊備份的重要提示**

如果你正在使用 OrderMori 1.1.0，請避免還原早於實際付款或退款記錄的備份。還原較舊備份可能使付款或退款歷史及永久財務鎖回退。還原前，請先保存目前資料的完整備份，並對照銀行或付款服務的記錄。如不確定，請保留現有資料並聯絡技術支援。

**English**

**Important notice about older backups in OrderMori 1.1.0**

If you use OrderMori 1.1.0, avoid restoring backups made before payments or refunds were recorded. Restoring an older backup can roll back payment or refund history and permanent financial locks. Before restoring, make a full backup of your current data and check your bank or payment provider’s records. If you are unsure, keep your current data and contact support.

## 双语网页本地预览

在仓库根目录运行 `python3 -m http.server 4178 --bind 127.0.0.1 --directory legal-site/public`。按 Ctrl+C 停止预览。

- 繁中 · [私隱政策](http://127.0.0.1:4178/privacy/) · [技術支援](http://127.0.0.1:4178/support/)
- English · [Privacy Policy](http://127.0.0.1:4178/en/privacy/) · [Support](http://127.0.0.1:4178/en/support/)

## 此版本的新功能 · 繁體中文（香港）

- 新增通用付款連結。核對本單收款資料後，可複製付款訊息或原始連結，再傳送給客人。
- 除港幣外，訂單、常用商品及付款通知現支援人民幣、新台幣、日圓和韓圜。
- 從「我的店舖」右上角開啟獨立設定，管理語言及備份。
- 加強備份還原，保護裝置已記錄的付款及退款歷史。

## What's New · English

- Add a payment link to an order, review the details, and copy the payment message or original link to send to your customer.
- Record orders, price saved products, and create payment notices in HKD, CNY, TWD, JPY, or KRW.
- Find language and backup controls in the new Settings page, accessible from My Shop.
- Improved backup restore protection for payment and refund history already recorded on your device.

## App Store 描述更新 · 繁體中文（香港）

OrderMori 是為小店、手作品牌、網店及透過訊息接單的賣家而設的 iPhone 開單工具。記下商品、買家、折扣及配送資料，製作清晰的付款通知，並在送貨前掌握每張訂單的付款狀態。

**以五種貨幣開單**
訂單、常用商品及付款通知支援港幣（HKD）、人民幣（CNY）、新台幣（TWD）、日圓（JPY）及韓圜（KRW）。你可設定新草稿的預設貨幣。每張訂單使用一種貨幣，按你輸入的金額記錄。

**整理收款資料，製作付款通知**
港幣訂單可選 FPS 轉數快、PayMe、AlipayHK 支付寶香港、WeChat Pay HK 微信支付香港、銀行轉帳或通用付款連結。其他四種貨幣可選銀行轉帳或通用付款連結。請自行核對銀行或收款服務是否支援該貨幣。

使用你提供的付款連結時，可在核對本單金額、貨幣及收款資料後，複製付款訊息或原始連結。付款通知可用繁體中文或英文，選擇黑白極簡或韓系柔和版面，並透過 iOS 分享面板傳送或儲存至相簿。請在銀行或收款服務確認實際到帳，再在 App 內標記付款。

**資料保存在你的裝置**
毋須建立 OrderMori 帳號。可在「設定」建立本機備份，並自行使用「檔案」儲存及匯入。還原時會核對裝置已知的付款及退款記錄。

**免費開始，一次購買升級**
Free 每個香港自然月可建立 15 張正式訂單。OrderMori Pro 是一次性 Apple 內購，解鎖無限開單，並可選擇移除新付款通知 PNG 的 OrderMori 署名。

## App Store Description · English

OrderMori is an iPhone order tool for small shops, independent makers, and sellers who take orders through chat. Record buyers, items, discounts, and delivery details, create clear payment notices, and follow each order from payment through fulfillment.

**Record orders in five currencies**
Use Hong Kong dollars (HKD), Chinese yuan (CNY), New Taiwan dollars (TWD), Japanese yen (JPY), or South Korean won (KRW) for orders, saved products, and payment notices. Set a default currency for new drafts. Each order uses one currency and records the amounts you enter.

**Prepare payment details and share a notice**
HKD orders support FPS, PayMe, AlipayHK, WeChat Pay HK, bank transfer, or a payment link. Orders in the other four currencies support bank transfer or a payment link. Check that your bank or payment provider accepts the order currency.

Add your own payment link, review the amount, currency, and payment details, then copy the payment message or original link. Create a PNG in Traditional Chinese or English using either notice template. Share it through the iOS share sheet or save it to Photos. Check your bank or payment provider for receipt before marking the order as paid.

**Keep your records on your device**
OrderMori works without an account. Create a local backup from Settings and use Files to save or import it. The app checks known payment and refund records when you restore.

**Free to start, with a one-time Pro upgrade**
Free includes 15 new saved orders per Hong Kong calendar month. OrderMori Pro is a one-time Apple in-app purchase that unlocks unlimited orders and the option to remove the OrderMori signature from new payment-notice PNGs.

The public 1.1.0 listings describe the older payment options and have no five-currency or payment-link instructions. The replacement descriptions bring the storefronts in line with the 1.2.0 feature set. [Hong Kong listing](https://apps.apple.com/hk/app/ordermori/id6828760365) · [US listing](https://apps.apple.com/us/app/ordermori/id6828760365)

## Apple Review Notes · English

OrderMori works on-device and requires no account or sign-in. The merchant enters order and payment details. OrderMori does not visit merchant-supplied payment links, process external payments, or automatically verify receipt. These links are provided by merchants for orders for their own goods or services delivered outside OrderMori. They cannot purchase OrderMori features. OrderMori Pro uses Apple’s non-consumable in-app purchase.

Each order has one currency. HKD orders can use FPS, PayMe, AlipayHK, WeChat Pay HK, bank transfer, or a payment link. CNY, TWD, JPY, and KRW orders can use bank transfer or a payment link. Merchants check whether their own provider supports the order currency.

To test a payment link without a payment account or a transaction:

1. Open **My Shop**, enter **Paper & Pine Demo** as the shop name, and tap **Save shop details**.
2. Open **Payment methods & official QR images → Payment link**. Enter **Demo Checkout** as the payment service name. On first setup, tick the merchant confirmation and tap **Save payment details**.
3. Open **Orders → New order**. Enter **Demo buyer**, add **Greeting card set** at **48.00** with quantity **2**, and keep **HKD** as the order currency. Choose **Payment link** in the payment-method picker and paste `https://checkout.example.invalid/pay?order=OM-DEMO`. This reserved example domain is only for checking the on-device workflow and can be copied without visiting it.
4. Tap **Review payment details**. Check the displayed amount, currency, service name and URL, then tap **Confirm payment details → Save order**.
5. In the saved order, tap **Create payment notice** to preview a PNG. The notice shows the payment domain. From the order details, tap **Copy payment message** or **Copy payment link**. You can paste into Notes to check the result. No message is sent from OrderMori.
6. To find Pro, scroll to the bottom of **My Shop → OrderMori Pro**. The same page contains **Restore Purchases**. Free users can create 15 finalized orders per Hong Kong calendar month. Pro unlocks unlimited finalized orders and optional removal of the signature from new payment-notice PNGs.

Apple separates digital features unlocked in-app from purchases of goods and services consumed outside the app. [App Review Guidelines, sections 3.1.1 and 3.1.3(e)](https://developer.apple.com/app-store/review/guidelines/#payments)

## App Store 截图规划

使用用户从真实 1.2.0 候选 App 拍摄的屏幕，分别准备繁中香港和英文版。测试数据使用虚构店铺与买家。付款域名使用审核说明中的保留示例域名。付款设置、图像和备份使用隔离测试资料。

| 画面 | 候选 App 画面及要准备的数据 |
|---|---|
| 1. 快速开单 | 新订单编辑页。店铺 `Paper & Pine Demo`、买家 `Demo buyer`、礼品卡套装两盒，每盒 HKD 48.00，合计 HKD 96.00。 |
| 2. 五币种 | 「預設貨幣 / Default currency」选项显示 HKD、CNY、TWD、JPY、KRW。截图前选中 HKD，测试订单保持原有数据。 |
| 3. 付款链接核对 | 同一 HKD 订单的核对面板，服务为 `Demo Checkout`，收款人为 `Paper & Pine Demo`，使用合成 HTTPS 链接，无真实权杖。 |
| 4. 两套付款通知 | 用同一笔未付款的 HKD 96.00 订单，在黑白極簡及韓系柔和各生成一张真实 PNG。各语言素材分别采用相应 App 和通知输出语言。 |
| 5. 订单及商品管理 | 订单列表和常用商品库取真实画面。准备 HKD 96.00 付款待确认、CNY 36.00 已付款、TWD 240.00 待发货、JPY 1200 和 KRW 18000 样本，以及对应币种的虚构商品。 |
| 6. 设置及备份保护 | 从我的店舖进入设置，再拍备份与还原页。使用隔离测试订单实际完成备份，并用早于付款的备份触发冲突提示。 |

## Phase 2B 原生验收交接

- 构建前核对最终源码 SHA、已确认的 Build 3、Release 配置、签名及上传范围，确认候选工程从无原生项目文件的源码生成。记录实际 EAS Build ID、版本和 Build Number。
- 确认 CocoaPods 解析到 `ExpoClipboard 58.0.4`，最终候选的 Expo Modules provider 引入 `ExpoClipboard` 并注册 `ClipboardModule`。在真实 iPhone 上复制链接及付款消息并粘贴读回，核对原始 URL 和查询参数。
- 从正式 1.1.0 原位升级至 SQLite v15，核对旧 HKD 订单、草稿、通知、商品和额度，然后验收五币种新建、编辑、通知和备份。实测单次及连续回退、重启、不同安装导入 v15 财务证据、合法旧 v11 ZIP、旧版拒绝 v15，以及原生数据库忙锁、还原失败和重试。
- 验收两套模板和两种输出语言，核对 Free 署名、已验证 Pro 去署名选项、历史 PNG 身份、实际 iOS 捕获、Files、系统分享、相簿及二维码导入。检查候选包 Info.plist 与聚合后的 Privacy Manifest。
- 实测 Apple Sandbox 商品价格、购买、恢复购买、重启权益和 Free 每香港自然月 15 张上限。检查小屏、Dynamic Type、VoiceOver、返回手势、权限提示和启动画面。

当前材料供审核与准备。实际截图由用户在原生候选 App 验收后制作。
