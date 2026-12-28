// Canonical interface messages. Customer-entered text and PNG content never pass through this catalog.
export const catalog = [
  {"id":"batchBusiness","zh":"批次收支","en":"Batch finances"},
  {"id":"batchArrivals","zh":"到貨管理","en":"Manage arrivals"},
  {"id":"batchBusinessInfo","zh":"按目前所屬批次及貨幣統計，不限日期。銷售額包含已退款訂單，退款只扣一次，保留實際成本。待收金額已扣除預付款，不計入銷售額。未付款取消及已移除訂單不計。","en":"All dates, grouped by current batch and currency. Sales include refunded orders. Refunds are deducted once and costs retained. Outstanding balances exclude applied prepayments and do not count as sales. Removed and cancelled unpaid orders are excluded."},
  {"id":"batchBusinessEmpty","zh":"此批次暫無可統計的訂單。","en":"No eligible orders in this batch yet."},
  {"id":"batchBusinessDue","zh":"待收金額","en":"Outstanding"},
  {"id":"batchBusinessCount","zh":"共 %{v0} 張 · 已結清 %{v1} 張（含退款 %{v2} 張）","en":"Orders: %{v0} · Settled: %{v1} (incl. %{v2} refunded)"},
  {"id":"batchBusinessStatus","zh":"待付款 %{v0} · 待履約 %{v1} · 已完成 %{v2}","en":"Unpaid: %{v0} · Awaiting fulfilment: %{v1} · Completed: %{v2}"},
  {"id":"batchBusinessFilter","zh":"篩選相關訂單","en":"Filter related orders"},
  {"id":"readyOrders","zh":"可發貨／交付","en":"Ready to fulfil"},
  {"id":"readyOrdersHint","zh":"已付款、全部到貨，尚未寄出或面交。","en":"Paid in full, all items arrived, awaiting shipment or pickup."},
  {"id":"readyShip","zh":"可發貨","en":"Ready to ship"},
  {"id":"readyPickup","zh":"可面交","en":"Ready for pickup"},
  {"id":"batchArrivalLocked","zh":"此批次目前不可修改到貨資料。","en":"Arrivals cannot be updated for this batch right now."},
  {"id":"batchArriveProduct","zh":"標記到貨","en":"Mark arrived"},
  {"id":"batchStockOut","zh":"標記斷貨","en":"Mark out of stock"},
  {"id":"batchConfirmStockOut","zh":"確認斷貨","en":"Confirm out of stock"},
  {"id":"batchArrivalScope","zh":"目前清單 · %{v0} 款","en":"Current list · Products: %{v0}"},
  {"id":"batchArrivalUnpaid","zh":"包括 %{v0} 張未付款訂單。","en":"Includes %{v0} unpaid order(s)."},
  {"id":"batchArrivalCount","zh":"只更新 %{v0} 張訂單中的 %{v1} 項未到貨商品，共 %{v2} 件。","en":"Only pending items will change. Orders: %{v0} · Lines: %{v1} · Units: %{v2}."},
  {"id":"batchStockOutHint","zh":"不會更改金額或自動退款。","en":"Amounts will stay unchanged. No refund will be issued."},
  {"id":"procurement","zh":"採購匯總","en":"Purchase summary"},
  {"id":"procurementPaid","zh":"只看已付款","en":"Paid only"},
  {"id":"procurementPending","zh":"只看未到貨","en":"Pending arrivals only"},
  {"id":"procurementScope","zh":"統計待履約訂單的訂購數量，包含已到貨及斷貨商品。","en":"Ordered quantities for unfulfilled orders, including arrived and out-of-stock items."},
  {"id":"procurementScopeOff","zh":"統計待履約訂單的訂購數量。","en":"Ordered quantities for unfulfilled orders."},
  {"id":"procurementScopePending","zh":"只計待履約訂單中標記為未到貨的商品，不含未追蹤商品。","en":"Only items marked pending in unfulfilled orders. Untracked items are excluded."},
  {"id":"procurementTotals","zh":"%{v0} 張訂單 · %{v1} 款 · 共 %{v2} 件","en":"Orders: %{v0} · Products: %{v1} · Units: %{v2}"},
  {"id":"procurementCopy","zh":"複製清單","en":"Copy list"},
  {"id":"procurementCopied","zh":"已複製商品、規格及數量。","en":"Products, variants and quantities copied."},
  {"id":"procurementEmpty","zh":"此批次暫無待履約的商品。","en":"No items awaiting fulfillment in this batch."},
  {"id":"procurementNoMatch","zh":"找不到符合條件的商品。","en":"No items match these filters."},
  {"id": "batchLinksImpact", "zh": "將新增、變更或移除 %{v0} 筆訂單批次關聯。", "en": "Order batch links to add, change or remove: %{v0}."},
  {"id": "batchPick", "zh": "選擇批次", "en": "Choose batch"},
  {"id": "batchNone", "zh": "不加入批次", "en": "No batch"},
  {"id": "batchOptional", "zh": "批次（選填）", "en": "Batch (optional)"},
  {"id": "batchStale", "zh": "批次已變更或已停止接單，請重新選擇。", "en": "This batch changed or closed. Choose again."},
  {"id": "batchAssign", "zh": "更改訂單所屬批次？", "en": "Change this order’s batch?"},
  {"id": "batchAccept", "zh": "確認更改", "en": "Confirm change"},
  {"id": "batchNoOrders", "zh": "此批次尚未有訂單。", "en": "No orders in this batch yet."},
  {"id": "batchTitle", "zh": "批次", "en": "Batches"},
  {"id": "batchAdd", "zh": "新增批次", "en": "New batch"},
  {"id": "batchEdit", "zh": "編輯批次", "en": "Edit batch"},
  {"id": "batchDetail", "zh": "批次詳情", "en": "Batch details"},
  {"id": "batchName", "zh": "批次名稱", "en": "Batch name"},
  {"id": "batchExample", "zh": "例如：日本代購 1 月第一團", "en": "e.g. Japan orders · January 1"},
  {"id": "batchSearch", "zh": "搜尋批次名稱", "en": "Search batches"},
  {"id": "batchOpen", "zh": "接單中", "en": "Open"},
  {"id": "batchClosed", "zh": "已截單", "en": "Closed"},
  {"id": "batchArchived", "zh": "已封存", "en": "Archived"},
  {"id": "shopTab", "zh": "店舖", "en": "Shop"},
  {"id": "batchFirst", "zh": "建立第一個批次", "en": "Create your first batch"},
  {"id": "batchCutoff", "zh": "截單日期", "en": "Order cutoff"},
  {"id": "batchEta", "zh": "預計到貨日期", "en": "Expected arrival"},
  {"id": "batchToday", "zh": "今日截單", "en": "Closes today"},
  {"id": "batchEmpty", "zh": "點選「新增批次」，記下截單及預計到貨日期。", "en": "Tap “New batch” to set a cutoff and expected arrival date."},
  {"id": "batchNoResults", "zh": "找不到符合的批次。", "en": "No matching batches."},
  {"id": "batchReopen", "zh": "重新接單", "en": "Reopen orders"},
  {"id": "batchClose", "zh": "立即截單", "en": "Close orders now"},
  {"id": "batchArchive", "zh": "封存批次", "en": "Archive batch"},
  {"id": "batchRestore", "zh": "恢復批次", "en": "Restore batch"},
  {"id": "batchSave", "zh": "儲存批次", "en": "Save batch"},
  {"id": "batchClear", "zh": "清除日期", "en": "Clear date"},
  {"id": "batchHint", "zh": "日期選填。截單當日仍可接單，以香港時間為準。", "en": "Dates are optional. Orders stay open through the cutoff date in Hong Kong time."},
  {"id": "batchNameError", "zh": "請填寫 1 至 80 個字符的批次名稱。", "en": "Enter a batch name of 1 to 80 characters."},
  {"id": "batchDateError", "zh": "請選擇有效日期。", "en": "Choose a valid date."},
  {"id": "batchRangeError", "zh": "預計到貨日期不能早於截單日期。", "en": "Expected arrival cannot be earlier than the cutoff."},
  {"id": "batchExpired", "zh": "截單日期已過，請先更改或清除日期。", "en": "The cutoff has passed. Change or clear the date first."},
  {"id": "batchConflict", "zh": "批次已變更或不存在，請返回批次列表重新開啟。", "en": "This batch changed or is no longer available. Reopen it from Batches."},
  {"id": "batchBackup", "zh": "備份批次資料無效。", "en": "The backup contains invalid batch data."},
  {"id": "batchImpact", "zh": "將取代或移除 %{v0} 個批次。", "en": "Batches to replace or remove: %{v0}."},
  {id:'confirmationStyle',zh:'訂單通知樣式',en:'Order summary style'},
  {id:'confirmationLanguage',zh:'訂單通知語言',en:'Order summary language'},
  {id:'confirmationTitle',zh:'訂單通知',en:'Order Summary'},
  {id:'confirmationInvalid',zh:'此訂單目前不能製作訂單通知。',en:'This order cannot be shared as a summary.'},
  {id:'confirmationPrivacy',zh:'只供核對商品及金額，不含收款資料或備註。',en:'For checking items and prices. Payment details and notes are excluded.'},
  {id:'confirmationFailed',zh:'訂單通知未能匯出，請重新預覽後再試。',en:'Could not export the order summary. Preview it again and retry.'},
  {id:'variantLabel',zh:'規格',en:'Variant'},
  {id:'variantOptional',zh:'規格（選填）',en:'Variant (optional)'},
  {id:'variantExample',zh:'例如：黑色 / M、01 色號',en:'e.g. Black / M or Shade 01'},
  {id:'variantLimit',zh:'規格最多 60 個字符，不可換行。商品名稱連同規格及分隔符最多 120 個字符。',en:'Enter up to 60 characters on one line. The name, separator and variant must fit within 120 characters.'},
  {"id": "backupCompactEmpty", "zh": "此裝置尚未建立備份。", "en": "No backup created on this device yet."},
  {"id": "backupCompactFiles", "zh": "請在「檔案」確認備份已儲存。", "en": "Check Files to confirm the backup was saved."},
  {"id": "backupCompactPrivacy", "zh": "備份未加密，含客戶及收款資料。請妥善保管，只還原可信的備份。", "en": "Backups are unencrypted and contain customer and payment details. Keep them private and restore only trusted files."},
  {"id": "backupCompactRestore", "zh": "還原不合併資料、不重設額度，也不授予 Pro。缺少已確認的預付款交易，或與本機財務紀錄衝突時，將無法還原。", "en": "Restoring won’t merge data, reset usage or grant Pro. Missing confirmed prepayment transactions or conflicting financial records block the restore."},
  {"id": "backupCompactDetails", "zh": "備份與還原說明", "en": "Backup and restore details"},
  {"id":"arrivalNoticeTitle","zh":"到貨通知","en":"Arrival notice"},
  {"id":"arrivalNoticeEligibility","zh":"目前沒有可發送的到貨通知。","en":"No arrival notice is available for this order."},
  {"id":"arrivalNoticeCopy","zh":"複製到貨通知","en":"Copy arrival notice"},
  {"id":"arrivalNoticeShare","zh":"分享到貨通知","en":"Share arrival notice"},
  {"id":"arrivalNoticeCopied","zh":"到貨通知已複製，請自行傳送給客人。","en":"Arrival notice copied. Send it to the customer yourself."},
  {"id":"arrivalNoticeFailed","zh":"未能輸出到貨通知，請重試。","en":"Could not copy or share the arrival notice. Try again."},
  {"id": "shipmentTitle", "zh": "發貨通知", "en": "Shipping notice"},
  {"id": "shipmentEligibility", "zh": "只有已登記發貨的有效訂單可以製作發貨通知。", "en": "Shipping notices are available only for active orders marked as shipped."},
  {"id": "shipmentCopy", "zh": "複製發貨通知", "en": "Copy shipping notice"},
  {"id": "shipmentShare", "zh": "分享發貨通知", "en": "Share shipping notice"},
  {"id": "shipmentCheck", "zh": "傳送前請核對通知內容及收件對象。", "en": "Check the message and recipient before sending."},
  {"id": "shipmentMissing", "zh": "未填寫運單號碼。你可以先返回補充，或直接分享以下通知。", "en": "No tracking number recorded. Go back to add one or share the message below."},
  {"id": "shipmentCopied", "zh": "發貨通知已複製，請自行傳送給客人。", "en": "Shipping notice copied. Send it to the customer yourself."},
  {"id": "shipmentFailed", "zh": "未能輸出發貨通知，請重試。", "en": "Could not copy or share the shipping notice. Try again."},
  {"id": "logisticsTitle", "zh": "物流資料", "en": "Shipping details"},
  {"id": "logisticsAdd", "zh": "新增物流資料", "en": "Add shipping details"},
  {"id": "logisticsSave", "zh": "儲存物流資料", "en": "Save shipping details"},
  {"id": "logisticsInvalid", "zh": "請檢查物流資料的長度及格式。", "en": "Check the length and format of the shipping details."},
  {"id": "logisticsLocked", "zh": "目前無法編輯物流資料。", "en": "Shipping details cannot be edited right now."},
  {"id": "logisticsBackup", "zh": "備份物流資料無效。", "en": "Invalid shipping details in the backup."},
  {"id": "logisticsImpact", "zh": "將更改或移除 %{v0} 張訂單的物流資料，可能恢復已清空的內容。", "en": "Shipping details will change for %{v0} orders. Previously cleared details may return."},
  {"id": "logisticsCompany", "zh": "物流公司", "en": "Carrier"},
  {"id": "logisticsTracking", "zh": "運單號碼", "en": "Tracking number"},
  {"id": "logisticsRecipient", "zh": "收件人", "en": "Recipient"},
  {"id": "logisticsAddress", "zh": "收件地址", "en": "Delivery address"},
  {"id": "logisticsClear", "zh": "清空物流資料", "en": "Clear shipping details"},
  {"id": "logisticsConfirm", "zh": "清空物流資料？", "en": "Clear shipping details?"},
  {"id": "logisticsWarning", "zh": "收件及運單資料會一併清空，原有發貨紀錄會保留。", "en": "This clears the recipient and tracking details. Dispatch history will be kept."},
  {"id": "logisticsPickup", "zh": "已改為面交，以下為原有物流資料。", "en": "Changed to pickup. Previous shipping details are shown below."},
  {"id": "logisticsCopy", "zh": "複製運單號碼", "en": "Copy tracking number"},
  {"id": "logisticsCopied", "zh": "已複製運單號碼", "en": "Tracking number copied"},
  {"id": "logisticsRecipientDetails", "zh": "收件資料", "en": "Delivery details"},
  {"id": "logisticsShow", "zh": "查看收件資料", "en": "Show delivery details"},
  {"id": "logisticsHide", "zh": "收起收件資料", "en": "Hide delivery details"},
  {"id": "logisticsHint", "zh": "各項選填。儲存不會登記發貨。發貨通知只會列出物流公司及運單號碼，不含收件資料。", "en": "All fields are optional. Saving won’t mark the order as shipped. Only the carrier and tracking number appear in shipping notices. Recipient details stay private."},
  {"id": "logisticsLimit", "zh": "最多 %{v0} 個字符", "en": "Up to %{v0} characters"},
  {id:'duplicateOrder',zh:'複製訂單',en:'Duplicate order'},
  {id:'duplicateFailed',zh:'未能複製訂單',en:'Could not duplicate order'},
  {id:'draftCount',zh:'草稿（%{v0}）',en:'Drafts (%{v0})'},
  {id:'draftBuyerMissing',zh:'未填寫買家',en:'No buyer yet'},
  {id:'draftItemCount',zh:'%{v0} 個品項',en:'Items: %{v0}'},
  {id:'draftImpact',zh:'將取代或移除 %{v0} 份草稿。',en:'Drafts to replace or remove: %{v0}'},
  {"id": "newsTitle", "zh": "新功能介紹", "en": "What’s New"},
  {"id": "newsSkip", "zh": "略過", "en": "Skip"},
  {"id": "newsStart", "zh": "開始使用", "en": "Get started"},
  {"id": "newsBatch", "zh": "按批次管理團購和代購", "en": "Manage group buys and shopping runs"},
  {"id": "newsBatchStart", "zh": "到「批次」新增一團，填上截單和預計到貨日期。開單時選擇批次，為商品填上顏色、尺碼等規格。", "en": "Create a batch in Batches and set a cutoff and expected arrival date. When taking orders, choose the batch and enter variants such as colour or size."},
  {"id": "newsBatchSummary", "zh": "「採購匯總」按商品和規格合計件數。「批次收支」按貨幣分開顯示銷售額和利潤。", "en": "Purchase summary groups quantities by product and variant. Batch finances shows sales and profit by currency."},
  {"id": "newsTrack", "zh": "新店舖預設開啟追蹤，升級後沿用原設定。可在「店舖」→「設定」切換，按規格標記到貨或斷貨，再分享通知。", "en": "Tracking is on for new shops. Updates keep your settings. Switch it on or off in Shop → Settings to track items by variant and share arrival notices."},
  {"id": "newsSummary", "zh": "未選收款方式也能分享商品、規格和金額，讓客人先核對訂單。", "en": "Share items, variants and prices for customers to check, even before choosing a payment method."},
  {"id": "newsReady", "zh": "在「訂單」找出已付款、全部到貨而尚未寄出或面交的訂單。", "en": "In Orders, find paid orders with all items in hand that still need shipping or pickup."},
  {"id": "newsTips", "zh": "你也可以試試", "en": "More to explore"},
  {id:'paypalOrderLink',zh:'本單 PayPal 收款連結',en:'PayPal payment link for this order'},
  {id:'paypalMethod',zh:'每張訂單獨立貼上連結',en:'Paste a separate link for each order'},
  {id:'paypalGuide',zh:'毋須預設。開單時選擇 PayPal，貼上該訂單的收款連結，到帳後手動確認。',en:'No setup needed. Choose PayPal when taking an order, paste its payment link and confirm receipt manually.'},
  {id:'paypalHost',zh:'請貼上 paypal.com 或 paypal.me 的完整 HTTPS 收款連結。',en:'Paste a full HTTPS payment link on paypal.com or paypal.me.'},
  {id:'paypalCheck',zh:'只接受 paypal.com 或 paypal.me 連結。請在 PayPal 核對收款人、應付金額及幣種，到帳後手動確認。',en:'Use paypal.com or paypal.me. Check the recipient, amount due and currency in PayPal. Confirm receipt manually after payment arrives.'},
  {id:'uiRange17',zh:'尚無客戶',en:'No customers yet'},
  {id:'uiRange16',zh:'%{v0} 張訂單',en:'Orders · %{v0}'},
  {id:'uiRange15',zh:'期間利潤',en:'Period profit'},
  {id:'uiRange14',zh:'期間內沒有此貨幣的結清或退款紀錄。',en:'No settlements or refunds in this currency for this period.'},
  {id:'uiRange13',zh:'待補成本訂單',en:'Orders missing costs'},
  {id:'uiRange12',zh:'收支明細',en:'Income & expenses'},
  {id:'uiRange11',zh:'%{v0} 張訂單待補成本',en:'Orders missing costs · %{v0}'},
  {id:'uiRange10',zh:'已結清 %{v0} 張',en:'Settled orders · %{v0}'},
  {id:'uiRange9',zh:'按香港時間統計，包含起止兩天。銷售及直接成本按結清日期計算，退款按確認退款日期扣減。僅供經營分析，不作會計、稅務或現金流報表。',en:'Both dates are included in Hong Kong time. Sales and direct costs count on settlement, refunds on confirmation. For business analysis only. This is not an accounting, tax or cash flow statement.'},
  {id:'uiRange8',zh:'統計說明',en:'About these figures'},
  {id:'uiRange7',zh:'套用',en:'Apply'},
  {id:'uiRange6',zh:'結束日期',en:'End date'},
  {id:'uiRange5',zh:'開始日期',en:'Start date'},
  {id:'uiRange4',zh:'日期範圍',en:'Date range'},
  {id:'uiRange3',zh:'自訂',en:'Custom'},
  {id:'uiRange2',zh:'上月',en:'Last month'},
  {id:'uiRange1',zh:'本月',en:'This month'},
  {id:'uiRange0',zh:'今日',en:'Today'},
  {id:'ui140Zero',zh:'暫無結餘',en:'No balance'},
  {id:'ui140Missing',zh:'查看待補成本',en:'View missing costs'},
  {id:'ui140All',zh:'查看全部訂單',en:'View all orders'},
  {id:'ui140Show',zh:'查看明細',en:'Show details'},
  {id:'ui140Hide',zh:'收起明細',en:'Hide details'},
  {id:'ui140Direct',zh:'直接成本',en:'Direct costs'},
  {id:'ui140Empty',zh:'尚未記錄成本',en:'No costs recorded yet'},
  {id:'ui140Record',zh:'記錄成本',en:'Record costs'},
  {id:'ui140Unit',zh:'銷售單價',en:'Unit selling price'},
  {id:'ui140Full',zh:'儲存後以預付款全額結清',en:'Paid in full by prepayment when saved'},
  {id:'ui140Linked',zh:'已關聯客戶',en:'Customer linked'},
  {id:'ui140Switch',zh:'更換客戶',en:'Change customer'},
  {id:'ui140NextDay',zh:'後一天',en:'Next day'},
  {id:'ui140PrevDay',zh:'前一天',en:'Prev day'},
  {id:'ui140Today',zh:'今天',en:'Today'},
  {id:'ui140Business',zh:'經營',en:'Business'},
  {id:'ui140Customers',zh:'客戶',en:'Customers'},
  {id:'backupCustomerProfiles',zh:'客戶檔案',en:'Customer profiles'},
  {id:'backupBalanceEntries',zh:'預付款交易（含抵扣及返還）',en:'Prepayment entries including applications and returns'},
  {id:'backupApplications',zh:'曾抵扣預付款的訂單',en:'Orders using prepayments'},
  {id:'backupCostEntries',zh:'成本紀錄（訂單）',en:'Orders with cost records'},
  {id:'costChanged',zh:'儲存後，改名、更改規格或刪除的商品會移除原有單位成本。',en:'Saving clears the unit cost of items you rename, change variants for or remove.'},
  {id:'costOverview',zh:'經營概況',en:'Business Overview'},
  {id:'costHeading',zh:'成本及利潤',en:'Costs & profit'},
  {id:'costEdit',zh:'編輯成本',en:'Edit costs'},
  {id:'costSave',zh:'儲存成本',en:'Save costs'},
  {id:'costEmpty',zh:'未記錄',en:'Not recorded'},
  {id:'costUnit',zh:'單位成本',en:'Unit cost'},
  {id:'costLine',zh:'品項成本',en:'Line cost'},
  {id:'costSales',zh:'銷售額',en:'Sales'},
  {id:'costRefund',zh:'退款額',en:'Refunds'},
  {id:'costNet',zh:'淨銷售額',en:'Net sales'},
  {id:'costGoods',zh:'商品總成本',en:'Cost of goods'},
  {id:'costFreight',zh:'實際運費成本',en:'Actual shipping cost'},
  {id:'costEstimate',zh:'預計利潤',en:'Estimated profit'},
  {id:'costEarnings',zh:'訂單利潤',en:'Order profit'},
  {id:'costMargin',zh:'利潤率',en:'Profit margin'},
  {id:'costMissing',zh:'成本未完整記錄，暫不計算利潤。',en:'Profit is unavailable until all costs are recorded.'},
  {id:'costInvalid',zh:'請核對成本金額、貨幣及商品資料。',en:'Check cost amounts, currency and items.'},
  {id:'costExplain',zh:'留空代表未記錄。沒有成本請填 0。成本只供店主查看。',en:'Leave blank for unknown costs. Enter 0 for no cost. Only you can see costs.'},
  {id:'costShipping',zh:'只填商家實際承擔的運費。向客戶收取的運費已計入銷售額。',en:'Enter only what you paid for shipping. Sales already include shipping charged to the buyer.'},
  {id:'costCancelled',zh:'已取消，未計入經營概況。',en:'Cancelled and excluded from Business Overview.'},
  {id:'costReadOnly',zh:'已取消的未付款訂單成本只供查閱。',en:'Costs for cancelled unpaid orders are read-only.'},
  {id:'costPrevious',zh:'上個月',en:'Previous'},
  {id:'costNext',zh:'下個月',en:'Next'},
  {id:'costCount',zh:'已結清 %{v0} 張 · 成本未完整 %{v1} 張',en:'Settled orders %{v0} · Missing costs %{v1}'},
  {id:'costUnverified',zh:'此貨幣有 %{v0} 張訂單的收款紀錄無法核實，未納入統計。',en:'Orders excluded across all dates in this currency due to unverified payment records · %{v0}'},
  {id:'costDescription',zh:'按香港時間統計。銷售及直接成本計入結清月份，退款計入確認退款月份。僅供經營分析，不作會計、稅務或現金流報表。',en:'Months follow Hong Kong time. Sales and direct costs count when settled. Refunds count when confirmed. For business insights only. This is not an accounting, tax or cash flow statement.'},
  {id:'costRelated',zh:'相關訂單',en:'Related orders'},
  {id:'costNoOrders',zh:'本月沒有此貨幣的結清或退款紀錄。',en:'No settlements or refunds this month in this currency.'},
  {id:'costMonth',zh:'本月利潤',en:'Profit this month'},
  {id:'costIncomplete',zh:'成本未完整',en:'Missing costs'},
  {id:'costOverwrite',zh:'將取代或移除 %{v0} 張訂單的成本資料。',en:'Restoring will replace or remove costs for %{v0} orders.'},
  {id:'creditLayout',zh:'預付款資料表結構不符，已停止操作並保留原有資料。',en:'The prepayment schema does not match. The operation stopped and existing data was preserved.'},
  {id:'creditReview',zh:'抵扣後請先核對餘款的付款連結。',en:'Confirm the payment link for the remaining amount before saving.'},
  {id:'creditApplied',zh:'預付款抵扣',en:'Prepayment applied'},
  {id:'creditReturned',zh:'訂單返還預付款',en:'Prepayment restored'},
  {id:'creditCheck',zh:'請重新核對客戶、可用結餘及抵扣金額。',en:'Check the customer, available balance and amount to apply again.'},
  {id:'creditTotal',zh:'訂單總額',en:'Order total'},
  {id:'creditDue',zh:'尚需支付',en:'Remaining due'},
  {id:'creditExternal',zh:'外部收款',en:'Paid externally'},
  {id:'creditRefund',zh:'外部退款',en:'Refunded externally'},
  {id:'creditFull',zh:'預付款全額結清',en:'Paid in full by prepayment'},
  {id:'creditMax',zh:'使用上限',en:'Use maximum'},
  {id:'creditRead',zh:'重新讀取結餘',en:'Refresh balance'},
  {id:'creditInput',zh:'抵扣金額（選填）',en:'Amount to apply (optional)'},
  {id:'creditLeft',zh:'抵扣後結餘',en:'Balance after payment'},
  {id:'creditDraft',zh:'正式儲存訂單才扣減結餘。草稿不保留抵扣金額。',en:'Prepayment is applied only when you save the order. Drafts do not keep this amount.'},
  {id:'creditConfirm',zh:'確認抵扣並儲存？',en:'Apply prepayment and save?'},
  {id:'creditLock',zh:'儲存後不能修改商品、金額或關聯客戶。',en:'Items, amounts and the linked customer cannot be changed after saving.'},
  {id:'creditPaid',zh:'請確認已在 App 外收到餘款 %{v0}。預付款已抵扣，不會重複扣減。',en:'Confirm you received the remaining %{v0} outside the app. The prepayment will not be applied again.'},
  {id:'creditCancel',zh:'取消後將返還 %{v0} 至客戶預付款結餘。此訂單不能恢復或移除。',en:'Cancelling restores %{v0} to the prepaid balance. You cannot restore or remove this order.'},
  {id:'creditRefundAll',zh:'整單退款將返還 %{v0} 至客戶預付款結餘，無須另行退款。',en:'A full refund restores %{v0} to the prepaid balance. No external refund is needed.'},
  {id:'creditRefundSplit',zh:'請先在 App 外退回 %{v0}。登記整單退款後，另有 %{v1} 返還至客戶預付款結餘。',en:'Refund %{v0} outside the app first. Recording the full refund will also restore %{v1} to the prepaid balance.'},
  {id:'prepaymentReceived',zh:'收到預付款',en:'Prepayment received'},
  {id:'prepaymentReturned',zh:'退回預付款',en:'Prepayment returned'},
  {id:'prepaymentReversed',zh:'沖正',en:'Reversal'},
  {id:'prepaymentSource',zh:'原交易 #%{v0}',en:'Original transaction #%{v0}' },
  {id:'prepaymentTitle',zh:'預付款及交易紀錄',en:'Prepayments & history'},
  {id:'prepaymentInconsistent',zh:'預付款結餘與交易紀錄不符，已停止操作。',en:'The prepayment balance and transaction history do not match. The operation was stopped.'},
  {id:'prepaymentDateerror',zh:'請填寫有效日期，不能晚於今天。',en:'Enter a valid date no later than today.'},
  {id:'prepaymentNoteerror',zh:'交易備註最多 500 字。',en:'Transaction notes can have up to 500 characters.'},
  {id:'prepaymentInteger',zh:'請輸入正整數金額。',en:'Enter a positive whole number.'},
  {id:'prepaymentDecimal',zh:'請輸入大於零的金額，最多兩位小數。',en:'Enter a positive amount with up to two decimal places.'},
  {id:'prepaymentLimit',zh:'沖正金額超過原交易尚可沖正的金額。',en:'The amount exceeds the remaining reversible amount for this transaction.'},
  {id:'prepaymentInsufficient',zh:'可用預付款不足。',en:'Insufficient prepaid balance.'},
  {id:'prepaymentOverflow',zh:'預付款結餘超出可記錄範圍。',en:'The prepaid balance exceeds the supported range.'},
  {id:'prepaymentOwner',zh:'預付款帳戶或交易歸屬無效。',en:'Invalid prepayment account or transaction ownership.'},
  {id:'prepaymentConflict',zh:'備份缺少本機已確認的預付款交易或紀錄有衝突，無法還原。',en:'This backup is missing confirmed prepayments or conflicts with local transactions. Restore blocked.'},
  {id:'prepaymentBackup',zh:'完整備份包含客戶預付款及交易備註。缺少本機已確認交易或紀錄有衝突時，無法還原。',en:'Full backups include customer prepayments and transaction notes. A backup with missing or conflicting confirmed transactions cannot be restored.'},
  {id:'prepaymentDeposit',zh:'登記收到預付款',en:'Record prepayment'},
  {id:'prepaymentRefund',zh:'登記退回預付款',en:'Record refund'},
  {id:'prepaymentReverse',zh:'沖正交易',en:'Reverse transaction'},
  {id:'prepaymentDay',zh:'交易日期 %{v0}',en:'Transaction date %{v0}'},
  {id:'prepaymentBalance',zh:'交易後結餘 %{v0}',en:'Balance after transaction %{v0}'},
  {id:'prepaymentIdentifier',zh:'交易編號 %{v0}',en:'Transaction ID %{v0}'},
  {id:'prepaymentDepositconfirm',zh:'請確認已在 App 外實際收到款項。',en:'Confirm you have received this payment outside the app.'},
  {id:'prepaymentRefundconfirm',zh:'請確認已在 App 外實際退回款項。',en:'Confirm you have returned this amount outside the app.'},
  {id:'prepaymentReverseconfirm',zh:'只更正帳面紀錄，原交易會保留。',en:'This corrects the balance and keeps the original record. No money will move.'},
  {id:'prepaymentDetail',zh:'交易詳情',en:'Transaction details'},
  {id:'prepaymentOriginal',zh:'原交易',en:'Original transaction'},
  {id:'prepaymentLeft',zh:'尚可沖正 %{v0}',en:'Available to reverse %{v0}'},
  {id:'prepaymentAvailable',zh:'可用結餘 %{v0}',en:'Available balance %{v0}'},
  {id:'prepaymentAmount',zh:'交易金額（%{v0}）',en:'Amount (%{v0})'},
  {id:'prepaymentDate',zh:'交易日期（YYYY-MM-DD）',en:'Transaction date (YYYY-MM-DD)'},
  {id:'prepaymentNote',zh:'交易備註（選填）',en:'Transaction note (optional)'},
  {id:'prepaymentRules',zh:'確認後不能修改或刪除。記錯款項可在原交易登記沖正。',en:'Confirmed entries cannot be edited or deleted. To correct an error, open the original transaction and record a reversal.'},
  {id:'prepaymentReview',zh:'核對交易',en:'Review transaction'},
  {id:'prepaymentFunds',zh:'可用預付款',en:'Available prepaid balance'},
  {id:'prepaymentDisclaimer',zh:'只記錄你已實際收取或退回的款項。OrderMori 不會處理、轉移或保管資金。',en:'Only record amounts you have already received or returned. OrderMori does not process, transfer or hold funds.'},
  {id:'prepaymentHistory',zh:'交易紀錄',en:'Transaction history'},
  {id:'prepaymentEmpty',zh:'此貨幣暫無交易紀錄。',en:'No transactions in this currency yet.'},
  {id:'customerDirectory',zh:'客戶管理',en:'Customers'},
  {id:'customerDetail',zh:'客戶詳情',en:'Customer details'},
  {id:'customerPick',zh:'選擇客戶',en:'Select customer'},
  {id:'customerAdd',zh:'新增客戶',en:'Add customer'},
  {id:'customerEdit',zh:'編輯客戶',en:'Edit customer'},
  {id:'customerSave',zh:'儲存客戶',en:'Save customer'},
  {id:'customerDelete',zh:'刪除客戶',en:'Delete customer'},
  {id:'customerDeletePrompt',zh:'刪除客戶？',en:'Delete customer?'},
  {id:'customerNoUndo',zh:'刪除後無法復原。',en:'This cannot be undone.'},
  {id:'customerName',zh:'客戶姓名（必填）',en:'Customer name (required)'},
  {id:'customerContact',zh:'聯絡資料（選填）',en:'Contact details (optional)'},
  {id:'customerNotes',zh:'客戶內部備註（選填）',en:'Internal customer notes (optional)'},
  {id:'customerPrivacy',zh:'聯絡資料及內部備註不會顯示於付款通知，完整備份會包含這些資料。',en:'Contact details and internal notes stay off payment notices. Full backups include both.'},
  {id:'customerSearch',zh:'搜尋客戶',en:'Search customers'},
  {id:'customerPlaceholder',zh:'搜尋姓名、聯絡資料或備註',en:'Search name, contact details or notes'},
  {id:'customerCount',zh:'%{v0} 位客戶',en:'Customers (%{v0})'},
  {id:'customerNoMatch',zh:'找不到符合的客戶。',en:'No matching customers.'},
  {id:'customerEmpty',zh:'新增客戶後，開單時便可直接選用。',en:'Add a customer to select them when creating an order.'},
  {id:'customerHistory',zh:'歷史訂單（%{v0}）',en:'Order history (%{v0})'},
  {id:'customerStats',zh:'待付款 %{v0} 張 · 待發貨／交付 %{v1} 張',en:'Unpaid %{v0} · Awaiting fulfilment %{v1}'},
  {id:'customerNoOrders',zh:'尚未有關聯訂單。',en:'No linked orders yet.'},
  {id:'customerSelected',zh:'已關聯：%{v0}',en:'Linked to %{v0}'},
  {id:'customerUnlink',zh:'解除關聯',en:'Unlink'},
  {id:'customerValidation',zh:'請填寫客戶姓名（最多 120 字），聯絡資料限 200 字，內部備註限 500 字。',en:'Enter a name (up to 120 characters). Contact details can have up to 200 characters and notes up to 500.'},
  {id:'customerMissing',zh:'找不到此客戶，請重新選擇。',en:'Customer unavailable. Select a customer again.'},
  {id:'customerLocked',zh:'客戶仍有草稿、歷史訂單或預付款紀錄，無法刪除。',en:'This customer has a draft, order history or prepayment records and cannot be deleted.'},
  {id:'customerInvalid',zh:'備份的客戶資料或訂單關聯無效。',en:'Invalid customer records or order links in this backup.'},
  {id:'customerImpact',zh:'將取代或移除 %{v0} 位客戶的資料或訂單關聯。',en:'Customers whose details or order links will be replaced or removed: %{v0}'},
  {id:'restoreOrder',zh:'恢復訂單',en:'Restore Order'},
  {id:'removeOrder',zh:'移除訂單',en:'Remove Order'},
  {id:'restoreOrderPrompt',zh:'恢復 %{v0} 後可繼續編輯及跟進。原有紀錄會保留，不會再次扣減額度。',en:'Restore %{v0} to edit and follow up again. Its history will be kept and no extra allowance will be used.'},
  {id:'removeOrderPrompt',zh:'移除 %{v0} 後，訂單會從列表及搜尋中隱藏，無法在 App 內直接復原。資料仍保留在本機及完整備份中，已用額度不會退還。',en:'Removing %{v0} hides it from lists and search. There is no direct undo. Records stay on this device and in full backups. Used allowance will not be returned.'},
  {id:'cancelledLocked',zh:'此訂單不可恢復或移除。',en:'This order cannot be restored or removed.'},
  {id:'cancelledInvalid',zh:'備份的訂單恢復或移除紀錄不一致。',en:'The backup contains inconsistent order restoration or removal records.'},
  {id:'cancelledImpact',zh:'有 %{v0} 張訂單的恢復或移除紀錄不同。還原後，訂單可能重新出現、隱藏或回到取消狀態。',en:'Orders with different restoration or removal histories: %{v0}. Orders may reappear, become hidden or return to cancelled status.'},
  {id:'confirmImpact',zh:'請先確認還原將影響的訂單及管理紀錄。',en:'Review and confirm the affected orders and management records before restoring.'},
  {id:'arrivalMenu',zh:'到貨篩選',en:'Filter by arrival'},
  {id:'arrivalShort',zh:'到貨',en:'Arrival'},
  {id:'arrivalAny',zh:'全部到貨狀態',en:'All arrival statuses'},
  {id:'arrivalSomePending',zh:'有未到貨商品',en:'Has pending items'},
  {id:'arrivalPartial',zh:'部分到貨',en:'Partially arrived'},
  {id:'arrivalFull',zh:'全部到貨',en:'All arrived'},
  {id:'arrivalSomeOut',zh:'有斷貨商品',en:'Has out-of-stock items'},
  {id:'arrivalBatch',zh:'批量到貨',en:'Mark Arrived'},
  {id:'arrivalBatchConfirm',zh:'確認到貨',en:'Confirm arrival'},
  {id:'arrivalBatchHint',zh:'將 %{v0} 項未到貨商品標記為已到貨。其他商品維持不變。',en:'Pending items to mark as arrived: %{v0}. Other items will stay unchanged.'},
  {id:'restoreArrivals',zh:'到貨紀錄：刪除 %{v0}，覆寫 %{v1}',en:'Arrival records: delete %{v0}, overwrite %{v1}'},
  {id:'restoreNotes',zh:'內部備註：刪除 %{v0}，覆寫 %{v1}',en:'Internal notes: delete %{v0}, overwrite %{v1}'},
  {id:'restoreSettings',zh:'追蹤設定：刪除 %{v0}，覆寫 %{v1}',en:'Tracking settings: delete %{v0}, overwrite %{v1}'},
  {id:'restoreDestructive',zh:'確認刪除或覆寫並還原',en:'Confirm changes and restore'},
  {id:'restoreStale',zh:'本機資料或備份已變更，請重新選擇備份並確認還原。',en:'Local data or the backup has changed. Select the backup again and confirm the restore.'},
  {id:'restoreApproval',zh:'請先確認將刪除或覆寫的到貨紀錄、內部備註及追蹤設定。',en:'Confirm the deletion or replacement of arrival records, internal notes and tracking settings first.'},
  {id:'settings',zh:'設定',en:'Settings'},
  {id:'settingsGeneral',zh:'一般設定',en:'General'},
  {id:'settingsAboutSupport',zh:'關於與支援',en:'About & support'},
  {id:'shopPlanUpgrade',zh:'升級 Pro，解鎖無限開單。',en:'Upgrade to Pro for unlimited orders.'},
  {id:'shopPlanAllowanceRules',zh:'免費額度規則',en:'Free allowance rules'},
  {id:'noticeBankPreviewCheck',zh:'請核對首末商品、應付總額、貨幣、銀行帳戶及頁尾。',en:'Check the first and last items, total due, currency, bank account and footer.'},
  {id:'noticeV3ReceiptInvalid',zh:'多幣種付款通知檔案的來源校驗失敗。',en:'The source of the multicurrency payment notice could not be verified.'},
  {id:'backupV3ReceiptInvalid',zh:'備份的多幣種付款通知版本或來源不符，未還原。',en:'The multicurrency payment notice version or source in the backup did not match. No data was restored.'},
  {id:'orderProductSeed',zh:'此商品沿用原訂單的貨幣及單價。',en:'This product uses the original order’s currency and unit price.'},
  {"id": "orderCurrency", "zh": "訂單貨幣", "en": "Order currency"},
  {"id": "draftDefaultCurrency", "zh": "建立草稿時的店舖預設貨幣", "en": "Shop default when this draft was created"},
  {"id": "orderCurrencyFixed", "zh": "正式訂單的貨幣固定。", "en": "The currency of a saved order is fixed."},
  {"id": "changeOrderCurrency", "zh": "更改訂單貨幣？", "en": "Change order currency?"},
  {"id": "changeOrderCurrencyBody", "zh": "更改貨幣會清除商品單價、折扣、運費及本單的收款選擇。請重新輸入金額及核對付款資料。不會進行匯率換算。", "en": "Changing currency clears unit prices, discounts, shipping charges and the selected payment details. Re-enter the amounts and review the payment details again. No currency conversion will be made."},
  {"id": "changeOrderCurrencyConfirm", "zh": "更改並清空金額", "en": "Change currency and clear amounts"},
  {"id": "orderItemPriceCurrency", "zh": "商品 %{v0} 單價（%{v1}）", "en": "Item %{v0} unit price (%{v1})"},
  {"id": "orderShippingAmountCurrency", "zh": "商家運費 %{v0}", "en": "Merchant shipping %{v0}"},
  {"id": "orderShippingCurrency", "zh": "商家收取運費（%{v0}）", "en": "Shipping charged by the merchant (%{v0})"},
  {"id": "orderDiscountCurrency", "zh": "整單固定折扣（%{v0}，選填）", "en": "Fixed order discount (%{v0}, optional)"},
  {"id": "integerOrderAmount", "zh": "請輸入非負整數金額。", "en": "Enter a non-negative whole-number amount."},
  {"id": "orderPaymentCurrencyCheck", "zh": "請自行核對收款服務、帳戶、金額及幣種。App 不會驗證服務支援或到帳。", "en": "Check the payment service, account, amount and currency yourself. The app does not verify service support or receipt of funds."},
  {"id": "emptyCurrencyCatalog", "zh": "尚未建立 %{v0} 常用商品", "en": "No %{v0} products saved yet"},
  {id:'b2aCurrencyLoading',zh:'正在讀取預設貨幣…',en:'Loading default currency…'},
  {"id": "b2aCurrency0", "zh": "港幣", "en": "Hong Kong dollar"},
  {"id": "cnyCurrencyName", "zh": "人民幣", "en": "Chinese Yuan"},
  {"id": "b2aCurrency1", "zh": "新台幣", "en": "New Taiwan dollar"},
  {"id": "b2aCurrency2", "zh": "日圓", "en": "Japanese yen"},
  {"id": "b2aCurrency3", "zh": "韓圜", "en": "South Korean won"},
  {"id": "b2aCurrency4", "zh": "貨幣", "en": "Currency"},
  {"id": "b2aCurrency5", "zh": "預設貨幣", "en": "Default currency"},
  {"id": "b2aCurrency6", "zh": "預設貨幣適用於之後新增的訂單，不會變更已有訂單及商品價格。", "en": "The default currency applies to new orders. Existing orders and product prices will stay unchanged."},
  {"id": "b2aCurrency7", "zh": "已有草稿會保留原有貨幣。", "en": "Existing drafts keep their original currency."},
  {"id": "b2aCurrency8", "zh": "更改預設貨幣不會進行匯率換算。", "en": "Changing the default currency does not convert any amounts."},
  {"id": "b2aCurrency9", "zh": "儲存設定", "en": "Save settings"},
  {"id": "b2aCurrency10", "zh": "預設貨幣已儲存。", "en": "Default currency saved."},
  {"id": "b2aCurrency11", "zh": "未能讀取預設貨幣，請點選重試。", "en": "Could not load the default currency. Tap to try again."},
  {"id": "b2aCurrency12", "zh": "按貨幣篩選", "en": "Filter by currency"},
  {"id": "b2aCurrency13", "zh": "此貨幣下沒有相符商品", "en": "No matching products in this currency"},
  {"id": "b2aCurrency14", "zh": "試試其他名稱、切換至全部，或新增此貨幣的商品。", "en": "Try another name, select All, or add a product in this currency."},
  {"id": "b2aCurrency15", "zh": "預設單價", "en": "Default unit price"},
  {"id": "b2aCurrency16", "zh": "更改商品貨幣？", "en": "Change product currency?"},
  {"id": "b2aCurrency17", "zh": "更改後會清除目前輸入的價格，請以新貨幣重新填寫。不會進行匯率換算。", "en": "This clears the entered price so you can enter a new price in the selected currency. No currency conversion will be made."},
  {"id": "b2aCurrency18", "zh": "清除價格並切換", "en": "Clear price and change currency"},
  {"id": "b2aCurrency19", "zh": "已儲存商品的貨幣固定。如需其他貨幣，請新增另一件商品。", "en": "A saved product keeps its currency. Add a separate product for another currency."},
  {"id": "b2aCurrency20", "zh": "已儲存商品的貨幣固定，請新增另一件商品。", "en": "A saved product keeps its currency. Add a separate product instead."},
  {"id": "b2aCurrency21", "zh": "此商品沿用原 HKD 訂單的貨幣及價格，不受店舖預設貨幣影響。", "en": "This product keeps the original HKD order currency and price, regardless of the shop default."},
  {"id": "b2aCurrency22", "zh": "請輸入非負整數單價，並保持在安全金額範圍內。", "en": "Enter a non-negative whole-number unit price within the safe amount range."},
  { id: 'currencyData', zh: '幣種或金額資料不一致，未變更任何資料。', en: 'Currency or amount data is inconsistent. Nothing was changed.' },
  { id: 'currencyUnavailable', zh: '此版本頁面暫未支援此幣種，請保留資料並稍後重試。', en: 'This page does not support this currency yet. Keep your data and try again later.' },
  { id: 'currencyMigration', zh: '資料無法安全升級，原有資料未變更。請保留備份並聯絡支援。', en: 'Data could not be upgraded safely. Existing data was not changed. Keep a backup and contact support.' },
  { id: 'noticeBlockedPaid', zh: '此訂單已付款，不能製作新的付款通知。', en: 'This order has been paid. A new payment notice is unavailable.' },
  { id: 'noticeBlockedRefunded', zh: '此訂單已退款，不能製作新的付款通知。', en: 'This order has been refunded. A new payment notice is unavailable.' },
  { id: 'noticeBlockedTitle', zh: '暫時無法製作付款通知', en: 'Payment notice unavailable' },
  { id: 'noticeBlockedDomainGuidance', zh: '請修改本單付款連結，並重新核對付款資料。', en: 'Edit the payment link on this order, then review and confirm the payment details again.' },
  { id: 'noticeBlockedEmptyLink', zh: '本單尚未填寫付款連結。', en: 'This order does not have a payment link yet.' },
  { id: 'noticeBlockedUnreviewed', zh: '本單尚未完成付款資料核對。', en: 'Payment details for this order have not been confirmed.' },
  { id: 'noticeBlockedReviewAgain', zh: '如曾修改付款資料或應付金額，請重新核對本單付款資料。', en: 'If the payment details or amount due have changed, review the payment details again.' },
  { id: 'noticeBlockedInconsistent', zh: '本單付款資料未能通過一致性檢查。', en: 'The payment details for this order failed a consistency check.' },
  { id: 'noticeBlockedUnknown', zh: '未能準備付款通知，請返回訂單查看。', en: 'Could not prepare the payment notice. Return to the order to review it.' },
  { id: 'noticeReadRetry', zh: '暫時未能讀取付款通知資料。', en: 'Could not load payment notice details. You can try again.' },
  { id: 'noticeBlockedHistory', zh: '仍可查看已儲存的歷史付款通知。', en: 'You can still view previously saved payment notices.' },
  { id: 'paymentDomainRequired', zh: '請輸入包含完整網域的 HTTPS 付款連結。', en: 'Enter an HTTPS payment link with a complete domain name.' },
  { id: 'paymentDomainHistorical', zh: '此付款連結不符合目前的網域格式要求。', en: 'This payment link does not meet the current domain format requirements.' },
  { id: 'paymentPreviewSendMessage', zh: '圖片不包含完整付款連結，請另行傳送付款訊息給客人。', en: 'The image does not include the full payment link. Send the payment message to your customer separately.' },
  { id: 'clipboardUnavailable', zh: '暫時無法使用系統剪貼簿，請稍後再試。', en: 'Clipboard is currently unavailable. Please try again.' },
  { id: 'paymentSendCopied', zh: '請將付款訊息或連結傳送給客人。', en: 'Send the payment message or link to your customer.' },
  {"id":"paymentRequestUi1","zh":"付款連結尚未完成有效的本單確認，請修改訂單並重新核對。","en":"The payment link has no valid confirmation for this order. Edit the order and review it again."},
  {"id":"paymentRequestUi2","zh":"未能複製付款資料，請重試。","en":"Could not copy payment details. Please try again."},
  {"id":"paymentRequestUi3","zh":"此訂單沒有可複製的付款連結。","en":"This order has no payment link available to copy."},
  {"id":"paymentRequestUi4","zh":"請返回此頁後再複製付款資料。","en":"Return to this screen before copying payment details."},
  {"id":"paymentRequestUi5","zh":"複製操作正在進行，請稍候。","en":"A copy operation is in progress. Please wait."},
  {"id":"paymentRequestUi6","zh":"付款連結已複製，請自行傳送給客人。","en":"Payment link copied. Send it to the customer yourself."},
  {"id":"paymentRequestUi7","zh":"付款訊息已複製，請自行傳送給客人。","en":"Payment message copied. Send it to the customer yourself."},
  {"id":"paymentRequestUi8","zh":"正在核對付款請求資格…","en":"Checking payment request eligibility…"},
  {"id":"paymentRequestUi9","zh":"製作付款通知","en":"Create payment notice"},
  {"id":"paymentRequestUi10","zh":"複製付款訊息","en":"Copy payment message"},
  {"id":"paymentRequestUi11","zh":"複製付款連結","en":"Copy payment link"},
  {"id":"paymentRequestUi12","zh":"正在複製…","en":"Copying…"},
  {"id":"paymentRequestUi14","zh":"請核對首末商品、總額、收款服務、付款網域及頁尾；圖片不包含完整付款連結。","en":"Check the first and last items, total, payment service, payment domain and footer. The image does not contain the full payment link."},
  {"id":"paymentRequestUi15","zh":"備份未加密，包含客戶聯絡資料、收件地址、運單號碼、內部備註、預付款流水、訂單成本、收款資料及可能含存取權杖的付款連結。請只儲存到可信位置，不要把完整備份傳給客人。","en":"Unencrypted backups include customer contacts, delivery addresses, tracking numbers, private notes, prepayment history, order costs, payment details and payment links that may contain access tokens. Save it only to a trusted location, and do not send the full backup to customers."},
  { id: 'paymentLinkShopSummary', zh: 'FPS、PayMe、AlipayHK、WeChat Pay HK、銀行轉帳及付款連結', en: 'FPS, PayMe, AlipayHK, WeChat Pay HK, bank transfer and Payment Link' },
  {"id":"paymentLinkUi1","zh":"付款連結","en":"Payment Link"},
  {"id":"paymentLinkUi2","zh":"收款服務名稱（必填）","en":"Payment service name (required)"},
  {"id":"paymentLinkUi3","zh":"收款服務名稱","en":"Payment service name"},
  {"id":"paymentLinkUi4","zh":"收款人名稱","en":"Payee name"},
  {"id":"paymentLinkUi5","zh":"建立訂單時，請貼上由收款服務商提供的付款連結。每張訂單需獨立核對。","en":"When creating an order, paste the payment link provided by your payment service. Review it separately for each order."},
  {"id":"paymentLinkUi6","zh":"收款服務名稱必填；名稱最多 120 個字元。","en":"Enter a payment service name. Names must be at most 120 Unicode characters."},
  {"id":"paymentLinkUi7","zh":"名稱最多 120 個字元。","en":"Names must be at most 120 Unicode characters."},
  {"id":"paymentLinkUi8","zh":"我已核對收款服務及收款人資料屬於本店。","en":"I have checked that the payment service and payee details belong to this shop."},
  {"id":"paymentLinkUi9","zh":"店舖確認不代表本單確認。App 不驗證支付服務、連結金額、有效期或真實到帳。","en":"Shop confirmation does not confirm this order. The app does not verify the payment service, link amount, expiry or receipt of funds."},
  {"id":"paymentLinkUi10","zh":"付款連結不能設為預設；此處不儲存付款網址。","en":"Payment Link cannot be the default. No payment URL is saved here."},
  {"id":"paymentLinkUi11","zh":"付款網域","en":"Payment domain"},
  {"id":"paymentLinkUi12","zh":"本單已確認","en":"Confirmed for this order"},
  {"id":"paymentLinkUi13","zh":"尚未確認本單付款資料","en":"Payment details for this order are not confirmed"},
  {"id":"paymentLinkUi14","zh":"隱藏完整連結","en":"Hide full link"},
  {"id":"paymentLinkUi15","zh":"查看完整連結","en":"View full link"},
  {"id":"paymentLinkUi16","zh":"完整連結可能包含訂單識別碼及存取憑據，請留意旁人及螢幕截圖。","en":"The full link may contain order identifiers and access credentials. Be mindful of nearby people and screenshots."},
  {"id":"paymentLinkUi17","zh":"更換本單收款資料？","en":"Replace payment details for this order?"},
  {"id":"paymentLinkUi18","zh":"本單連結及確認將清除，請重新貼上並核對。","en":"This order’s link and confirmation will be cleared. Paste and review the link again."},
  {"id":"paymentLinkUi19","zh":"更換收款資料","en":"Replace payment details"},
  {"id":"paymentLinkUi21","zh":"核對付款資料","en":"Review payment details"},
  {"id":"paymentLinkUi22","zh":"本單付款連結","en":"Payment link for this order"},
  {"id":"paymentLinkUi23","zh":"僅檢查 HTTPS 格式，不驗證支付服務、收款對象、金額、有效期或真實到帳。請自行向服務商核對本單。","en":"Only HTTPS syntax is checked. The payment service, payee, amount, expiry and receipt of funds are not verified. Check this order with your service provider."},
  {"id":"paymentLinkUi24","zh":"本次核對於準備後 10 分鐘失效；修改資料或離開畫面後需重新核對。","en":"This review expires 10 minutes after preparation. Review again after changing details or leaving the screen."},
  {"id":"paymentLinkUi25","zh":"確認本單付款資料","en":"Confirm payment details"},
  {"id":"paymentLinkUi26","zh":"本次核對已失效","en":"This review has expired"},
  {"id":"paymentLinkUi27","zh":"請重新核對，或明確儲存為尚未確認的普通訂單。","en":"Review again, or explicitly save an ordinary order with unconfirmed payment details."},
  {"id":"paymentLinkUi28","zh":"儲存未確認訂單","en":"Save unconfirmed order"},
  {"id":"paymentLinkUi29","zh":"尚未填寫本單連結","en":"No payment link entered for this order"},
  {"id":"paymentLinkUi30","zh":"連結格式不符合要求","en":"Link format does not meet the requirements"},
  {"id":"paymentLinkUi31","zh":"付款資料已變更，請重新核對","en":"Payment details changed. Review them again."},
  {"id":"paymentLinkUi32","zh":"格式符合要求，尚未確認","en":"Format accepted, not yet confirmed"},
  {"id":"paymentLinkUi33","zh":"未能完成本次核對，請重新核對。","en":"This review could not be completed. Review the details again."},
  {"id":"paymentLinkUi34","zh":"可儲存空連結或尚未確認的普通訂單；未完成資料不能用於正式付款請求。","en":"You can save an ordinary order with an empty link or unconfirmed details. Incomplete details cannot be used for a formal payment request."},
  { id: 'paymentLinkData', zh: '付款連結資料或確認會話無效，請重新核對。', en: 'Payment link details or confirmation session are invalid. Review them again.' },
  { id: 'backupPaymentLink', zh: '備份付款連結、確認綁定或來源不一致，未還原。', en: 'The backup has inconsistent payment links, confirmation bindings or sources. Nothing was restored.' },
  { id: 'backupPaymentLinkAsync', zh: '付款連結備份必須完成非同步一致性檢查。', en: 'Payment link backups require the asynchronous consistency check to finish.' },
  { id: 'backupCurrency', zh: '備份訂單幣種不支援。', en: 'The backup contains an unsupported order currency.' },
  { id: 'paymentLinkStructure', zh: '付款連結資料結構不支援或不一致。', en: 'Payment link data has an unsupported or inconsistent structure.' },
  { id: 'paymentLinkDigest', zh: '付款連結一致性檢查未能完成。', en: 'The payment link consistency check could not be completed.' },
  { id: 'paymentUrlTooLong', zh: '付款連結最多 8,192 個 UTF-8 位元組；未截斷內容。', en: 'Payment links are limited to 8,192 UTF-8 bytes. The text was not truncated.' },
  { id: 'paymentUrlCharacters', zh: '付款連結不能包含空白、控制字元、方向控制字元或反斜線。', en: 'Payment links cannot contain whitespace, control characters, directional controls or backslashes.' },
  { id: 'paymentUrlScheme', zh: '請提供完整的 HTTPS 付款連結。', en: 'Provide a complete HTTPS payment link.' },
  { id: 'paymentUrlAuthority', zh: '付款連結的主機或連接埠格式不支援，請核對原始連結。', en: 'The payment link has an unsupported host or port format. Check the original link.' },
  { id: 'paymentUrlCredentials', zh: '付款連結不能包含使用者名稱或密碼。', en: 'Payment links cannot contain a username or password.' },
  { id: 'paymentUrlFormat', zh: '付款連結格式不完整，請核對原始連結。', en: 'The payment link format is incomplete. Check the original link.' },
  { id: 'backupFinancialLock', zh: '備份訂單的付款紀錄與永久財務鎖不一致，未還原。', en: 'The backup has inconsistent payment history and permanent financial locks. No data was restored.' },
  {"id": "trackingSetting", "zh": "商品到貨追蹤", "en": "Item Arrival Tracking"},
  {"id": "trackingHint", "zh": "適用於團購、預購及代購。關閉後會保留已有紀錄。", "en": "For group buys, preorders and proxy shopping. Turning this off keeps existing records."},
  {"id": "trackingPending", "zh": "未到貨", "en": "Pending"},
  {"id": "trackingArrived", "zh": "已到貨", "en": "Arrived"},
  {"id": "trackingStock", "zh": "斷貨", "en": "Out of stock"},
  {"id": "trackingUntracked", "zh": "未追蹤", "en": "Not tracked"},
  {"id": "trackingNone", "zh": "未追蹤到貨", "en": "Arrivals not tracked"},
  {id:'arrivalProgressTitle',zh:'到貨進度',en:'Arrival progress'},
  {"id": "trackingProgress", "zh": "已到貨 %{v0}/%{v1} 項", "en": "Arrived %{v0}/%{v1}"},
  {"id": "trackingShortage", "zh": "斷貨 %{v0} 項", "en": "Out of stock %{v0}"},
  {"id": "trackingRemaining", "zh": "未追蹤 %{v0} 項", "en": "Not tracked %{v0}"},
  {"id": "trackingCorrect", "zh": "更正到貨紀錄？", "en": "Correct arrivals?"},
  {"id": "trackingConfirm", "zh": "確認更正", "en": "Confirm correction"},
  {"id": "trackingLabel", "zh": "%{v0}，到貨狀態：%{v1}", "en": "%{v0}, arrival status: %{v1}"},
  {"id": "trackingSelect", "zh": "選擇到貨狀態", "en": "Choose arrival status"},
  {"id": "trackingStart", "zh": "開始追蹤本單", "en": "Track this order"},
  {"id": "trackingRest", "zh": "追蹤其餘商品", "en": "Track remaining items"},
  {"id": "trackingNote", "zh": "店主內部備註", "en": "Internal note"},
  {"id": "trackingPrivacy", "zh": "只供店主查看，不會顯示於客戶通知或分享圖片。", "en": "Only you can see this note. It stays off customer notices and shared images."},
  {"id": "trackingEdit", "zh": "編輯", "en": "Edit"},
  {"id": "trackingAdd", "zh": "新增備註", "en": "Add note"},
  {"id": "trackingClearTitle", "zh": "清空內部備註？", "en": "Clear internal note?"},
  {"id": "trackingClearHint", "zh": "儲存後會移除此備註的內容。", "en": "Saving will clear this note."},
  {"id": "trackingClearConfirm", "zh": "確認清空", "en": "Confirm clear"},
  {"id": "trackingClear", "zh": "清空備註", "en": "Clear note"},
  {"id": "trackingCannotEdit", "zh": "目前無法編輯，請重新讀取訂單。", "en": "Editing is unavailable. Reload this order."},
  {"id": "trackingReload", "zh": "捨棄輸入並重新讀取", "en": "Discard edits and reload"},
  {"id": "trackingSave", "zh": "儲存備註", "en": "Save note"},
  {"id": "trackingDeleteConfirm", "zh": "請重新核對並確認刪除商品及其到貨紀錄。", "en": "Review and confirm removing the item and its arrival record."},
  {"id": "trackingRemove", "zh": "移除商品？", "en": "Remove item?"},
  {"id": "trackingRemoveHint", "zh": "儲存訂單時會一併刪除「%{v0}」的到貨紀錄。", "en": "Saving the order will also delete the arrival record for “%{v0}”."},
  {"id": "trackingRemoveAction", "zh": "移除商品", "en": "Remove item"},
  {"id": "trackingResetTitle", "zh": "重設到貨狀態？", "en": "Reset arrival status?"},
  {"id": "trackingResetHint", "zh": "已更改 %{v0} 項商品的名稱、規格或數量。儲存後，這些商品會重設為未到貨。", "en": "Items with a changed name, variant or quantity: %{v0}. Saving will reset their arrival status to pending."},
  {"id": "trackingResetSave", "zh": "確認重設並儲存", "en": "Reset and save"},
  { id: 'arrivalConflict', zh: '資料已變更，請重新核對。', en: 'Details changed. Review them again.' },
  { id: 'arrivalReset', zh: '請確認商品名稱、規格或數量變更後，將此商品重設為未到貨。', en: 'Confirm resetting this item to pending after changing its name, variant or quantity.' },
  { id: 'arrivalCancelled', zh: '已取消訂單只供查看。', en: 'Cancelled orders are read-only.' },
  { id: 'arrivalReadOnly', zh: '此訂單目前不可修改到貨資料。', en: 'Arrival tracking cannot be edited for this order.' },
  { id: 'arrivalCompleted', zh: '請確認要更正已完成訂單的到貨資料。', en: 'Confirm correcting arrival details for this completed order.' },
  { id: 'arrivalNoteLength', zh: '內部備註最多 500 個字符。', en: 'Internal notes can contain up to 500 characters.' },
  { id: 'arrivalMissing', zh: '備份缺少到貨或內部備註資料。', en: 'Arrival or internal note data is missing from the backup.' },
  { id: 'arrivalInvalidItem', zh: '備份商品到貨資料無效。', en: 'Invalid item arrival data in the backup.' },
  { id: 'arrivalInvalidNote', zh: '備份內部備註無效。', en: 'Invalid internal note in the backup.' },
  { id: 'arrivalInvalidSettings', zh: '備份到貨設定無效。', en: 'Invalid arrival settings in the backup.' },
  { id: 'arrivalInvalidData', zh: '備份到貨或內部備註資料不一致。', en: 'Inconsistent arrival or internal note data in the backup.' },
  { id: 'arrivalUpdateRequired', zh: '請更新 App 後再還原。', en: 'Update the app before restoring.' },
  { id: 'orderFinancialProtection', zh: '訂單付款紀錄與永久財務鎖不一致，只可查看資料。', en: 'The payment history conflicts with the permanent financial lock. This order is read-only.' },
  { id: 'paymentAlipayHk', zh: 'AlipayHK 支付寶香港', en: 'AlipayHK' },
  { id: 'paymentWeChatPayHk', zh: 'WeChat Pay HK 微信支付香港', en: 'WeChat Pay HK' },
  { id: 'paymentMissingQr', zh: '請匯入官方收款碼。', en: 'Import the official payment code.' },
  { id: 'paymentOptionalPayee', zh: '收款人名稱（選填）', en: 'Payee name (optional)' },
  { id: 'paymentQrSource', zh: '請使用相應支付服務或其授權服務商提供、適合本店收款用途的收款碼。切勿上載付款碼。', en: 'Use a collection QR from the relevant payment service or an authorised provider that is suitable for your shop to receive payments. Do not upload a QR used to make payments.' },
  { id: 'paymentSaveBeforeReview', zh: '請先儲存變更，再核對並確認新的收款資料。', en: 'Save your changes first, then check and confirm the updated payment details.' },
  { id: 'paymentReviewSaved', zh: '變更已儲存。請核對新資料，勾選商家確認後再儲存。', en: 'Changes saved. Check the updated details, tick merchant confirmation, then save again.' },
  { id: 'paymentReadyToSave', zh: '已填妥，待儲存', en: 'Complete, pending save' },
  { id: 'paymentSavedReadFailed', zh: '資料已儲存，但未能讀回確認狀態。請重新讀取。', en: 'Details were saved, but confirmation status could not be read. Reload the settings.' },
  { id: 'paymentImageMissing', zh: '圖片缺失', en: 'Image missing' },
  { id: 'paymentImageInvalid', zh: '圖片無效', en: 'Image invalid' },
  { id: 'paymentShopSummary', zh: 'FPS、PayMe、AlipayHK、WeChat Pay HK 及銀行轉帳', en: 'FPS, PayMe, AlipayHK, WeChat Pay HK and bank transfer' },
  {
    "id": "m0001",
    "zh": "新增訂單",
    "en": "New order"
  },
  {
    "id": "m0002",
    "zh": "訂單詳情",
    "en": "Order details"
  },
  {
    "id": "m0003",
    "zh": "修改訂單",
    "en": "Edit order"
  },
  {
    "id": "m0004",
    "zh": "付款通知預覽",
    "en": "Payment notice preview"
  },
  {
    "id": "m0005",
    "zh": "常用商品",
    "en": "Saved products"
  },
  {
    "id": "m0006",
    "zh": "備份與還原",
    "en": "Backup & restore"
  },
  {
    "id": "m0007",
    "zh": "收款資料",
    "en": "Payment details"
  },
  {
    "id": "m0008",
    "zh": "收款設定",
    "en": "Payment settings"
  },
  {
    "id": "m0011",
    "zh": "繼續未完成的訂單？",
    "en": "Continue your draft?"
  },
  {
    "id": "m0013",
    "zh": "繼續草稿",
    "en": "Continue draft"
  },
  {
    "id": "m0014",
    "zh": "我的店舖",
    "en": "My Shop"
  },
  {
    "id": "m0015",
    "zh": "訂單管理",
    "en": "Order management"
  },
  {
    "id": "m0016",
    "zh": "設定店舖名稱",
    "en": "Set shop name"
  },
  {
    "id": "m0017",
    "zh": "待付款 %{v0}，查看訂單",
    "en": "Awaiting payment: %{v0}. View orders"
  },
  {
    "id": "m0018",
    "zh": "待付款",
    "en": "Awaiting payment"
  },
  {
    "id": "m0019",
    "zh": "待發貨及面交 %{v0}，查看訂單",
    "en": "To ship or hand over: %{v0}. View orders"
  },
  {
    "id": "m0020",
    "zh": "待發貨／交付",
    "en": "To ship / hand over"
  },
  {
    "id": "m0021",
    "zh": "清除搜尋",
    "en": "Clear search"
  },
  {
    "id": "m0022",
    "zh": "繼續未完成的訂單",
    "en": "Continue unfinished order"
  },
  {
    "id": "m0023",
    "zh": "已暫存 · 不佔 Free 額度",
    "en": "Draft saved · No Free usage"
  },
  {
    "id": "m0024",
    "zh": " 以下可能為上次讀取的資料。",
    "en": " The information below may be from the last successful read."
  },
  {
    "id": "m0025",
    "zh": "搜尋結果",
    "en": "Search results"
  },
  {
    "id": "m0026",
    "zh": "最近訂單",
    "en": "Recent orders"
  },
  {
    "id": "m0028",
    "zh": "新增額度已用完，已有訂單仍可管理。",
    "en": "No new order allowance remains. Existing orders can still be managed."
  },
  {
    "id": "m0029",
    "zh": "正在讀取訂單…",
    "en": "Loading orders…"
  },
  {
    "id": "m0030",
    "zh": "沒有符合的訂單",
    "en": "No matching orders"
  },
  {
    "id": "m0031",
    "zh": "從第一張訂單開始",
    "en": "Start with your first order"
  },
  {
    "id": "m0032",
    "zh": "試試其他買家、編號或篩選條件。",
    "en": "Try another buyer, order number or filter."
  },
  {
    "id": "m0033",
    "zh": "把買家與商品整理成訂單，\n在這裡輕鬆跟進收款與交付。",
    "en": "Keep buyers and items together in an order.\nTrack payment and delivery here."
  },
  {
    "id": "m0034",
    "zh": "清除搜尋及篩選",
    "en": "Clear search & filters"
  },
  {
    "id": "m0035",
    "zh": "點按右上方「新增訂單」開始。",
    "en": "Tap “New order” at the top right to begin."
  },
  {
    "id": "m0036",
    "zh": "讓每張訂單，都有你的店舖名字。",
    "en": "Your shop name on every order."
  },
  {
    "id": "m0037",
    "zh": "店舖資料",
    "en": "Shop details"
  },
  {
    "id": "m0038",
    "zh": "店舖名稱",
    "en": "Shop name"
  },
  {
    "id": "m0039",
    "zh": "填寫你的店舖名稱",
    "en": "Enter your shop name"
  },
  {
    "id": "m0040",
    "zh": "店舖簡介（選填）",
    "en": "Shop description (optional)"
  },
  {
    "id": "m0041",
    "zh": "簡單介紹你的店舖",
    "en": "A short introduction to your shop"
  },
  {
    "id": "m0042",
    "zh": "修改資料只影響新訂單，歷史訂單保持原貌。",
    "en": "Changes apply to new orders. Historical orders keep their original details."
  },
  {
    "id": "m0043",
    "zh": "儲存店舖資料",
    "en": "Save shop details"
  },
  {
    "id": "m0044",
    "zh": "店舖資料已儲存在此 iPhone。",
    "en": "Shop details saved on this iPhone."
  },
  {
    "id": "m0045",
    "zh": "管理收款方式及官方二維碼",
    "en": "Manage payment methods and official QR images"
  },
  {
    "id": "m0046",
    "zh": "收款方式與官方二維碼",
    "en": "Payment methods & official QR images"
  },
  {
    "id": "m0047",
    "zh": "FPS、PayMe 及銀行轉帳",
    "en": "FPS, PayMe and bank transfer"
  },
  {
    "id": "m0048",
    "zh": "管理常用商品名稱與預設單價",
    "en": "Manage saved product names and default prices"
  },
  {
    "id": "m0049",
    "zh": "常用商品庫",
    "en": "Product library"
  },
  {
    "id": "m0050",
    "zh": "儲存名稱及單價，下次開單直接選用",
    "en": "Save a name and price for your next order"
  },
  {
    "id": "m0051",
    "zh": "資料與備份",
    "en": "Data & backup"
  },
  {
    "id": "m0052",
    "zh": "完整本機備份，安全取代還原",
    "en": "Full local backup and safe replacement restore"
  },
  {
    "id": "m0053",
    "zh": "%{v0} / %{v1} 張",
    "en": "%{v0} / %{v1} orders"
  },
  {
    "id": "m0055",
    "zh": "Pro 購買尚未開放。",
    "en": "Pro purchases are not available yet."
  },
  {
    "id": "m0056",
    "zh": "本機資料，無需登入",
    "en": "Local data. No sign-in."
  },
  {
    "id": "m0057",
    "zh": "資料只儲存在此裝置，請自行保管備份；刪除 App 將移除本機資料。",
    "en": "Data is stored only on this device. Keep your own backup; deleting the app removes local data."
  },
  {
    "id": "m0058",
    "zh": "手動確認已收款",
    "en": "Manually confirm payment"
  },
  {
    "id": "m0059",
    "zh": "糾正誤標付款",
    "en": "Correct payment marked in error"
  },
  {
    "id": "m0060",
    "zh": "登記已交付",
    "en": "Record handover"
  },
  {
    "id": "m0061",
    "zh": "登記已發貨",
    "en": "Record shipment"
  },
  {
    "id": "m0062",
    "zh": "登記整單退款",
    "en": "Record full refund"
  },
  {
    "id": "m0063",
    "zh": "取消訂單",
    "en": "Cancel order"
  },
  {
    "id": "m0064",
    "zh": "請先在收款渠道核對已收到整單 %{v0}。OrderMori 不會自動核實到帳。確認後金額及對外資料永久鎖定，糾正誤標也不解鎖。",
    "en": "Check your payment channel for the full %{v0} first. OrderMori does not verify receipt. Confirming permanently locks amounts and customer-facing details, even if the payment mark is later corrected."
  },
  {
    "id": "m0065",
    "zh": "僅適用於誤標，請填寫原因。不能用此操作代替真實退款；改回未付款後，金額仍永久鎖定。",
    "en": "Only use this to correct an incorrect payment mark. Enter a reason. This cannot replace a real refund. Amounts remain permanently locked after reverting to unpaid."
  },
  {
    "id": "m0066",
    "zh": "請確認已實際完成面交。登記後不能反向改回待履約。",
    "en": "Confirm that the items have actually been handed over. This cannot be reverted to pending fulfilment."
  },
  {
    "id": "m0067",
    "zh": "請確認已實際寄出商品。這不代表物流已簽收，登記後不能反向改回待履約。",
    "en": "Confirm that the items have actually been shipped. This does not confirm delivery and cannot be reverted to pending fulfilment."
  },
  {
    "id": "m0068",
    "zh": "請先在 App 外完成整單退款 %{v0}，再登記結果。本 App 不會發起退款；原金額及已發貨／交付事實會保留。不支援部分退款。",
    "en": "Complete the full %{v0} refund outside the app first, then record it here. The app does not issue refunds. Original amounts and shipment/handover records are kept. Partial refunds are not supported."
  },
  {
    "id": "m0069",
    "zh": "取消 %{v0}（%{v1}）後會保留全部紀錄，不退還建立額度。",
    "en": "Cancelling %{v0} (%{v1}) keeps all records. The used allowance is not returned."
  },
  {
    "id": "m0070",
    "zh": "建立時未填寫店舖名稱",
    "en": "No shop name was set when created"
  },
  {
    "id": "m0071",
    "zh": "曾確認付款，金額及對外資料已永久鎖定。",
    "en": "Payment was previously confirmed. Amounts and customer-facing details are permanently locked."
  },
  {
    "id": "m0072",
    "zh": "點按星號，將本單商品另存為常用商品。",
    "en": "Tap a star to save an item to your product library."
  },
  {
    "id": "m0073",
    "zh": "將 %{v0} 儲存為常用商品",
    "en": "Save %{v0} as a product"
  },
  {
    "id": "m0074",
    "zh": "商家運費",
    "en": "Shipping charged by shop"
  },
  {
    "id": "m0075",
    "zh": "買家另向順豐支付運費，不計入商家應收；商品貨款仍需先付。",
    "en": "The buyer pays SF Express separately. This is excluded from the shop total; payment for the items is still due first."
  },
  {
    "id": "m0076",
    "zh": "已登記整單退款 %{v0}。原金額與履約紀錄保留。",
    "en": "Full refund of %{v0} recorded. Original amounts and fulfilment history are kept."
  },
  {
    "id": "m0077",
    "zh": "訂單備註",
    "en": "Order note"
  },
  {
    "id": "m0078",
    "zh": "歷史付款通知",
    "en": "Historical payment notices"
  },
  {
    "id": "m0079",
    "zh": "付款通知",
    "en": "Payment notice"
  },
  {
    "id": "m0080",
    "zh": "跟進訂單",
    "en": "Manage order"
  },
  {
    "id": "m0081",
    "zh": "手動登記事實；App 不核實到帳、不寄貨，亦不執行退款。",
    "en": "Record facts manually. The app does not verify payments, ship items or issue refunds."
  },
  {
    "id": "m0082",
    "zh": "狀態紀錄",
    "en": "Status history"
  },
  {
    "id": "m0083",
    "zh": "已另存為常用商品，原訂單保持不變。",
    "en": "Saved to your product library. The original order is unchanged."
  },
  {
    "id": "m0084",
    "zh": "關閉，不更改",
    "en": "Close without changes"
  },
  {
    "id": "m0085",
    "zh": "取消原因（選填）",
    "en": "Cancellation reason (optional)"
  },
  {
    "id": "m0086",
    "zh": "原因／說明（必填）",
    "en": "Reason / explanation (required)"
  },
  {
    "id": "m0087",
    "zh": "已核對，確認已收款",
    "en": "Checked: confirm payment received"
  },
  {
    "id": "m0088",
    "zh": "已完成外部整單退款，確認登記",
    "en": "Full refund completed externally: record it"
  },
  {
    "id": "m0089",
    "zh": "確認登記",
    "en": "Confirm record"
  },
  {
    "id": "m0090",
    "zh": "返回，不更改",
    "en": "Back without changes"
  },
  {
    "id": "m0091",
    "zh": "把此備註提供給客人？",
    "en": "Show this note to the customer?"
  },
  {
    "id": "m0092",
    "zh": "請核對內容不含內部紀錄、私人聯絡方式或配送地址。只有此明確確認版本才會輸出。\n\n%{v0}",
    "en": "Check that it contains no internal records, private contact details or delivery addresses. Only this explicitly confirmed version will be included.\n\n%{v0}"
  },
  {
    "id": "m0093",
    "zh": "不包含",
    "en": "Exclude note"
  },
  {
    "id": "m0094",
    "zh": "確認為客戶可見",
    "en": "Confirm customer-visible note"
  },
  {
    "id": "m0095",
    "zh": "請先儲存店舖名稱",
    "en": "Save your shop name first"
  },
  {
    "id": "m0096",
    "zh": "到我的店舖設定名稱後，再返回此頁明確補齊快照。",
    "en": "Set your shop name in My Shop, then return here to explicitly complete this snapshot."
  },
  {
    "id": "m0097",
    "zh": "補齊此訂單的店舖快照？",
    "en": "Complete this order’s shop snapshot?"
  },
  {
    "id": "m0098",
    "zh": "將明確保存目前店名「%{v0}」及店舖簡介。已有名稱的訂單不會被改寫。",
    "en": "This explicitly saves the current shop name “%{v0}” and description. Orders with an existing shop name will not be overwritten."
  },
  {
    "id": "m0099",
    "zh": "確認補齊",
    "en": "Confirm snapshot"
  },
  {
    "id": "m0100",
    "zh": "兩款模板均免費 · 只讀取已保存的訂單快照",
    "en": "Both templates are free · Uses saved order snapshots only"
  },
  {
    "id": "m0101",
    "zh": "包含已確認給客人看的訂單備註",
    "en": "Include the note confirmed for the customer"
  },
  {
    "id": "m0102",
    "zh": "對外快照已鎖定，通知設定保持原樣。",
    "en": "Customer-facing details are locked. Notice settings remain unchanged."
  },
  {
    "id": "m0103",
    "zh": "本機 PNG 檔案 · %{v0}",
    "en": "Local PNG files · %{v0}"
  },
  {
    "id": "m0104",
    "zh": "正在準備%{v0}…",
    "en": "Preparing %{v0}…"
  },
  {
    "id": "m0105",
    "zh": "%{v0}尚未完成預覽，沒有沿用其他模板圖片。",
    "en": "%{v0} is not ready. No other template’s image has been substituted."
  },
  {
    "id": "m0106",
    "zh": "重試所選模板",
    "en": "Retry selected template"
  },
  {
    "id": "m0107",
    "zh": "返回已儲存的%{v0}",
    "en": "Return to saved %{v0}"
  },
  {
    "id": "m0108",
    "zh": "請先重新構建包含 view-shot 及 SVG 的 Development Build，才能生成付款通知。",
    "en": "Rebuild the Development Build with view-shot and SVG before generating payment notices."
  },
  {
    "id": "m0109",
    "zh": "明確補齊店舖快照",
    "en": "Explicitly complete shop snapshot"
  },
  {
    "id": "m0110",
    "zh": "重新確認目前備註給客人查看",
    "en": "Reconfirm current note for the customer"
  },
  {
    "id": "m0111",
    "zh": "修改訂單及收款快照",
    "en": "Edit order & payment snapshot"
  },
  {
    "id": "m0112",
    "zh": "店舖新設定不會回寫舊單。請在修改訂單頁明確選擇已確認的收款方式並儲存；不會新增訂單或扣額度。",
    "en": "New shop settings do not update old orders. Explicitly select a confirmed payment method in Edit order and save. This does not create an order or use allowance."
  },
  {
    "id": "m0113",
    "zh": "預覽模板或資料來源不一致，請重試。",
    "en": "Preview template or source data does not match. Please retry."
  },
  {
    "id": "m0114",
    "zh": "訂單已改變或任務已取消，請重新預覽。",
    "en": "The order changed or the task was cancelled. Preview it again."
  },
  {
    "id": "m0115",
    "zh": "PNG 未能顯示，請重新產生。",
    "en": "PNG could not be displayed. Please generate it again."
  },
  {
    "id": "m0116",
    "zh": "%{v0}預覽未成功，請重試。",
    "en": "%{v0} preview failed. Please retry."
  },
  {
    "id": "m0117",
    "zh": "正在讀取已儲存 PNG…",
    "en": "Loading saved PNG…"
  },
  {
    "id": "m0118",
    "zh": "%{v0} PNG · %{v1} × %{v2} px · %{v3}。請核對首末商品、總額、收款碼及頁尾；尺寸吻合不等於內容或掃碼驗證通過。",
    "en": "%{v0} PNG · %{v1} × %{v2} px · %{v3}. Check the first and last items, total, payment code and footer. Matching dimensions do not verify content or scan reliability."
  },
  {
    "id": "m0119",
    "zh": "本機已儲存圖片",
    "en": "Saved local image"
  },
  {
    "id": "m0120",
    "zh": "擷取 %{v0} 秒",
    "en": "Captured in %{v0} seconds"
  },
  {
    "id": "m0121",
    "zh": "PNG 已保存到 App 本機檔案。分享及相簿副本由你分別操作。",
    "en": "PNG saved in the app’s local files. Sharing and photo library copies are separate actions."
  },
  {
    "id": "m0122",
    "zh": "已儲存到本機檔案",
    "en": "Saved to local files"
  },
  {
    "id": "m0123",
    "zh": "產生並儲存 PNG",
    "en": "Generate & save PNG"
  },
  {
    "id": "m0124",
    "zh": "重新產生預覽",
    "en": "Regenerate preview"
  },
  {
    "id": "m0125",
    "zh": "重新產生 / 檢查內容",
    "en": "Regenerate / check content"
  },
  {
    "id": "m0126",
    "zh": "建立未加密備份",
    "en": "Create unencrypted backup"
  },
  {
    "id": "m0127",
    "zh": "備份包含買家、訂單及收款資料。請妥善保管，只儲存到你信任的位置；不會自動上傳。",
    "en": "Backups contain buyer, order and payment details. Keep them safe and save only to locations you trust. Nothing is uploaded automatically."
  },
  {
    "id": "m0128",
    "zh": "取消",
    "en": "Cancel"
  },
  {
    "id": "m0129",
    "zh": "建立備份",
    "en": "Create backup"
  },
  {
    "id": "m0130",
    "zh": "正在建立及核對備份…",
    "en": "Creating and verifying backup…"
  },
  {
    "id": "m0131",
    "zh": "備份已在本機建立並核對。請繼續儲存到「檔案」。",
    "en": "Backup created and verified locally. Continue to save it to Files."
  },
  {
    "id": "m0132",
    "zh": "取代此裝置的資料？",
    "en": "Replace this device’s data?"
  },
  {
    "id": "m0133",
    "zh": "還原將取代此裝置現有的店舖及訂單資料。建議先建立目前資料的備份。常用商品庫亦會被取代；舊備份沒有常用商品時，商品庫將為空。還原不合併訂單，不恢復 Pro 購買權益，累計用量取有效記錄的較高值。",
    "en": "Restoring replaces this device’s shop and order data. Back up your current data first. The product library is also replaced; an older backup without products restores an empty library. Orders are not merged, Pro purchases are not restored, and valid cumulative usage is kept at the higher value."
  },
  {
    "id": "m0134",
    "zh": "確認還原並取代",
    "en": "Confirm replacement restore"
  },
  {
    "id": "m0135",
    "zh": "把資料留在自己手上",
    "en": "Keep your data in your hands"
  },
  {
    "id": "m0136",
    "zh": "完整備份包含店舖、訂單、客戶、預付款、成本、常用商品、草稿、物流資料、收款原圖及本機付款通知。",
    "en": "Full backups include shop details, orders, customers, prepayments, costs, products, drafts, shipping details, original payment images and local payment notices."
  },
  {
    "id": "m0137",
    "zh": "備份未加密，可能包含買家及收款資料。校驗可檢查損壞，不能證明來源可信。請只還原你信任的備份。",
    "en": "Backups are not encrypted and may contain buyer and payment details. Checks detect corruption, not authenticity. Restore only backups you trust."
  },
  {
    "id": "m0138",
    "zh": "正在建立",
    "en": "Creating"
  },
  {
    "id": "m0139",
    "zh": "從備份還原",
    "en": "Restore from backup"
  },
  {
    "id": "m0140",
    "zh": "正在只讀檢查備份…",
    "en": "Inspecting backup read-only…"
  },
  {
    "id": "m0141",
    "zh": "已取消選擇，現有資料未變更。",
    "en": "Selection cancelled. Current data is unchanged."
  },
  {
    "id": "m0142",
    "zh": "%{v0}此時間不代表已保存到外部位置。",
    "en": "%{v0}This time does not confirm that the backup was saved externally."
  },
  {
    "id": "m0143",
    "zh": "最近本機成功建立：%{v0}",
    "en": "Last created locally: %{v0}"
  },
  {
    "id": "m0144",
    "zh": "尚未在此裝置記錄成功建立的備份。",
    "en": "No successful local backup creation has been recorded on this device."
  },
  {
    "id": "m0145",
    "zh": "本機備份已就緒",
    "en": "Local backup ready"
  },
  {
    "id": "m0146",
    "zh": "儲存到檔案",
    "en": "Save to Files"
  },
  {
    "id": "m0147",
    "zh": "正在開啟系統面板…",
    "en": "Opening system panel…"
  },
  {
    "id": "m0148",
    "zh": "在系統面板選擇「儲存到檔案」，可選 Files、iCloud Drive 或你提供的其他位置。關閉／取消面板不代表已儲存。",
    "en": "Choose “Save to Files” in the system panel, then Files, iCloud Drive or another available location. Closing or cancelling the panel does not confirm saving."
  },
  {
    "id": "m0149",
    "zh": "還原前確認",
    "en": "Review before restore"
  },
  {
    "id": "m0150",
    "zh": "還原將取代此裝置現有的店舖及訂單資料。",
    "en": "Restoring replaces this device’s existing shop and order data."
  },
  {
    "id": "m0151",
    "zh": "常用商品庫會一併取代；舊備份沒有商品時還原為空庫。累計建立用量不回退。此備份不授予 Pro；本機資料無法防止卸載或完全抹除後重設累計用量。",
    "en": "The product library will also be replaced. Older backups without products restore an empty library. Cumulative usage never decreases. Backups do not grant Pro. Local data cannot prevent usage resets after uninstalling or completely erasing the device."
  },
  {
    "id": "m0152",
    "zh": "檢查並確認還原",
    "en": "Review & confirm restore"
  },
  {
    "id": "m0153",
    "zh": "取消還原",
    "en": "Cancel restore"
  },
  {
    "id": "m0154",
    "zh": "已取消還原，現有資料未變更。",
    "en": "Restore cancelled. Current data is unchanged."
  },
  {
    "id": "m0155",
    "zh": "替換還原，不合併訂單。支援本 App 的 .ordermori.zip 及舊版 .ordermori 備份；目前上限 256 MB、512 個檔案。請保持 App 開啟直到完成。",
    "en": "Replacement restore only; orders are not merged. Supports .ordermori.zip and legacy .ordermori backups. Current limits: 256 MB and 512 files. Keep the app open until complete."
  },
  {
    "id": "m0156",
    "zh": "備份日期",
    "en": "Backup date"
  },
  {
    "id": "m0157",
    "zh": "訂單 / 商品項目",
    "en": "Orders / line items"
  },
  {
    "id": "m0158",
    "zh": "%{v0} 件",
    "en": "%{v0} products"
  },
  {
    "id": "m0159",
    "zh": "實際圖片檔案",
    "en": "Actual image files"
  },
  {
    "id": "m0160",
    "zh": "%{v0} 個",
    "en": "%{v0} files"
  },
  {
    "id": "m0161",
    "zh": "累計已建立訂單",
    "en": "Cumulative orders created"
  },
  {
    "id": "m0162",
    "zh": "%{v0} 張",
    "en": "%{v0} orders"
  },
  {
    "id": "m0163",
    "zh": "備份包大小",
    "en": "Backup size"
  },
  {
    "id": "m0164",
    "zh": "離開未儲存的設定？",
    "en": "Leave without saving settings?"
  },
  {
    "id": "m0165",
    "zh": "原有收款設定及訂單快照不會改變。",
    "en": "Existing payment settings and order snapshots will not change."
  },
  {
    "id": "m0166",
    "zh": "繼續編輯",
    "en": "Keep editing"
  },
  {
    "id": "m0167",
    "zh": "捨棄修改",
    "en": "Discard changes"
  },
  {
    "id": "m0168",
    "zh": "匯入官方收款圖片",
    "en": "Import official payment image"
  },
  {
    "id": "m0169",
    "zh": "請選擇從官方支付工具取得、屬於本店的原圖。匯入圖片不代表 App 已驗證付款碼。",
    "en": "Choose an original image from an official payment tool belonging to your shop. Importing an image does not mean the app has verified the payment code."
  },
  {
    "id": "m0170",
    "zh": "選擇官方原圖",
    "en": "Choose official original"
  },
  {
    "id": "m0171",
    "zh": "移除此設定的收款圖片？",
    "en": "Remove this setting’s payment image?"
  },
  {
    "id": "m0172",
    "zh": "儲存後會從目前設定移除。既有訂單引用的舊圖片仍會保留。",
    "en": "Saving removes it from current settings. Old images referenced by existing orders will be kept."
  },
  {
    "id": "m0173",
    "zh": "移除圖片",
    "en": "Remove image"
  },
  {
    "id": "m0174",
    "zh": "返回收款方式",
    "en": "Back to payment methods"
  },
  {
    "id": "m0175",
    "zh": "未儲存",
    "en": "Unsaved"
  },
  {
    "id": "m0176",
    "zh": "找不到此收款方式。",
    "en": "Payment method not found."
  },
  {
    "id": "m0177",
    "zh": "只儲存在這部裝置",
    "en": "Stored only on this device"
  },
  {
    "id": "m0178",
    "zh": "收款標識（選填一種）",
    "en": "Payment identifier (choose one, optional)"
  },
  {
    "id": "m0179",
    "zh": "電話",
    "en": "Phone"
  },
  {
    "id": "m0180",
    "zh": "電郵",
    "en": "Email"
  },
  {
    "id": "m0181",
    "zh": "%{v0}可填一種 FPS 標識，或只上載官方收款碼。",
    "en": "%{v0}Enter one FPS identifier, or upload only an official payment code."
  },
  {
    "id": "m0182",
    "zh": "FPS ID 為 7 或 9 位數字。",
    "en": "FPS IDs contain 7 or 9 digits."
  },
  {
    "id": "m0183",
    "zh": "銀行收款資料",
    "en": "Bank transfer details"
  },
  {
    "id": "m0184",
    "zh": "銀行名稱",
    "en": "Bank name"
  },
  {
    "id": "m0185",
    "zh": "收款人姓名",
    "en": "Account holder name"
  },
  {
    "id": "m0186",
    "zh": "官方收款二維碼",
    "en": "Official payment QR image"
  },
  {
    "id": "m0187",
    "zh": "尚未上載官方收款圖片",
    "en": "No official payment image uploaded"
  },
  {
    "id": "m0188",
    "zh": "圖片記錄缺失，請重新匯入或移除此設定的圖片。",
    "en": "Image record missing. Import it again or remove the image from this setting."
  },
  {
    "id": "m0189",
    "zh": "替換官方碼",
    "en": "Replace official image"
  },
  {
    "id": "m0190",
    "zh": "從照片匯入官方碼",
    "en": "Import official image from Photos"
  },
  {
    "id": "m0191",
    "zh": "正在處理，請稍候…",
    "en": "Processing, please wait…"
  },
  {
    "id": "m0192",
    "zh": "PNG / JPEG · 最多 20 MB、4,000 萬像素 · 不裁剪或壓縮。%{v0}",
    "en": "PNG / JPEG · Up to 20 MB and 40 megapixels · No cropping or compression. %{v0}"
  },
  {
    "id": "m0193",
    "zh": "PayMe 只採用官方收款碼。",
    "en": "PayMe uses official payment codes only."
  },
  {
    "id": "m0194",
    "zh": "我已核對銀行、收款人及帳號屬於本店。",
    "en": "I checked that the bank, account holder and account number belong to my shop."
  },
  {
    "id": "m0195",
    "zh": "我已核對官方來源及收款對象；文字與圖片如同時提供，均屬於同一帳戶。",
    "en": "I checked the official source and recipient. Any text and image provided belong to the same account."
  },
  {
    "id": "m0196",
    "zh": "%{v0}App 不驗證帳戶或真實到帳。",
    "en": "%{v0}The app does not verify accounts or receipt of funds."
  },
  {
    "id": "m0197",
    "zh": "官方碼可能含固定金額，請逐單核對。",
    "en": "An official code may include a fixed amount. Check it for each order."
  },
  {
    "id": "m0198",
    "zh": "可先儲存未完成設定；資料及商家確認未齊備前，不能設為預設或用於正式付款通知。既有訂單快照不變。",
    "en": "You can save incomplete settings. Until the details and merchant confirmation are complete, they cannot be a default or used for official payment notices. Existing order snapshots remain unchanged."
  },
  {
    "id": "m0199",
    "zh": "儲存收款資料",
    "en": "Save payment details"
  },
  {
    "id": "m0200",
    "zh": "儲存未完成設定",
    "en": "Save incomplete settings"
  },
  {
    "id": "m0201",
    "zh": "%{v0}資料已儲存。",
    "en": "%{v0} details saved."
  },
  {
    "id": "m0202",
    "zh": "%{v0}已儲存，仍未完成設定。",
    "en": "%{v0} saved, but settings are still incomplete."
  },
  {
    "id": "m0203",
    "zh": "預設收款方式已儲存，只套用到之後新開的草稿。",
    "en": "Default payment method saved. It applies only to new drafts created from now on."
  },
  {
    "id": "m0204",
    "zh": "預設收款方式已清除。",
    "en": "Default payment method cleared."
  },
  {
    "id": "m0205",
    "zh": "未能更新預設收款方式",
    "en": "Could not update default payment method"
  },
  {
    "id": "m0206",
    "zh": "暫不能設為預設",
    "en": "Cannot set as default yet"
  },
  {
    "id": "m0207",
    "zh": "未完成設定可以儲存，但不能設為預設或用於正式付款通知。",
    "en": "Incomplete settings can be saved, but cannot be a default or used for official payment notices."
  },
  {
    "id": "m0208",
    "zh": "稍後處理",
    "en": "Later"
  },
  {
    "id": "m0209",
    "zh": "完善資料",
    "en": "Complete details"
  },
  {
    "id": "m0210",
    "zh": "目前已是預設方式",
    "en": "Already the default method"
  },
  {
    "id": "m0211",
    "zh": "此方式只會套用到之後新開的草稿，既有草稿及訂單不變。",
    "en": "This applies only to future new drafts. Existing drafts and orders remain unchanged."
  },
  {
    "id": "m0212",
    "zh": "讓客人知道如何付款",
    "en": "Let customers know how to pay"
  },
  {
    "id": "m0213",
    "zh": "每張訂單使用一種收款方式。資料只儲存在此裝置。",
    "en": "One payment method per order. Details stay on this device."
  },
  {
    "id": "m0214",
    "zh": "正在儲存預設收款方式…",
    "en": "Saving default payment method…"
  },
  {
    "id": "m0215",
    "zh": "已填妥 · 商家已確認",
    "en": "Complete · Merchant confirmed"
  },
  {
    "id": "m0216",
    "zh": "資料未完成",
    "en": "Details incomplete"
  },
  {
    "id": "m0217",
    "zh": "尚未設定",
    "en": "Not set up"
  },
  {
    "id": "m0218",
    "zh": "編輯%{v0}",
    "en": "Edit %{v0}"
  },
  {
    "id": "m0219",
    "zh": " · 預設暫停",
    "en": " · Default paused"
  },
  {
    "id": "m0220",
    "zh": "預設",
    "en": "Default"
  },
  {
    "id": "m0221",
    "zh": "設為預設",
    "en": "Set default"
  },
  {
    "id": "m0222",
    "zh": "查看目前預設方式說明",
    "en": "View current default method information"
  },
  {
    "id": "m0223",
    "zh": "只套用到之後新開的草稿",
    "en": "Applies only to future new drafts"
  },
  {
    "id": "m0224",
    "zh": "查看%{v0}未完成原因",
    "en": "See why %{v0} is incomplete"
  },
  {
    "id": "m0225",
    "zh": "查看具體原因，並可前往完善資料",
    "en": "See the reasons and complete the details"
  },
  {
    "id": "m0226",
    "zh": "開啟%{v0}",
    "en": "Open %{v0}"
  },
  {
    "id": "m0227",
    "zh": "只套用完整且經商家確認的預設資料到新草稿。預設資料變為未完成或圖片缺失時會暫停套用；既有草稿及訂單不變。",
    "en": "Only complete, merchant-confirmed default details apply to new drafts. Incomplete details or missing images pause the default. Existing drafts and orders remain unchanged."
  },
  {
    "id": "m0228",
    "zh": "清除預設收款方式",
    "en": "Clear default payment method"
  },
  {
    "id": "m0229",
    "zh": "「已填妥」只表示商家已提供並確認資料；App 不驗證官方碼、帳戶或真實到帳。",
    "en": "“Complete” means the merchant supplied and confirmed the details. The app does not verify official codes, accounts or receipt of funds."
  },
  {
    "id": "m0230",
    "zh": "移除常用商品？",
    "en": "Remove saved product?"
  },
  {
    "id": "m0231",
    "zh": "將從商品庫移除「%{v0}」。已帶入草稿及歷史訂單的名稱、價格、數量與付款通知保持不變。",
    "en": "Remove “%{v0}” from the library. Names, prices, quantities and notices already copied into drafts or historical orders remain unchanged."
  },
  {
    "id": "m0232",
    "zh": "已移除常用商品。",
    "en": "Saved product removed."
  },
  {
    "id": "m0233",
    "zh": "讓下一張訂單更快",
    "en": "Make the next order quicker"
  },
  {
    "id": "m0234",
    "zh": "常用名稱與單價，帶入後可獨立修改。",
    "en": "Reuse names and prices, then edit them independently."
  },
  {
    "id": "m0235",
    "zh": "先儲存一件常用商品",
    "en": "Save your first product"
  },
  {
    "id": "m0236",
    "zh": "試試其他名稱，或新增一件商品。",
    "en": "Try another name, or add a product."
  },
  {
    "id": "m0237",
    "zh": "只需名稱與預設單價，開單時便可快速選用。",
    "en": "Just a name and default price to speed up your next order."
  },
  {
    "id": "m0238",
    "zh": "編輯 %{v0}",
    "en": "Edit %{v0}"
  },
  {
    "id": "m0239",
    "zh": "移除 %{v0}",
    "en": "Remove %{v0}"
  },
  {
    "id": "m0240",
    "zh": "常用商品已儲存。",
    "en": "Product saved."
  },
  {
    "id": "m0241",
    "zh": "還原完成。店舖、訂單及圖片已重新載入；累計建立用量不會回退。",
    "en": "Restore complete. Shop details, orders and images have been reloaded. Cumulative creation usage will not decrease."
  },
  {
    "id": "m0242",
    "zh": "正在安全還原…",
    "en": "Restoring safely…"
  },
  {
    "id": "m0243",
    "zh": "請保持 App 開啟，完成後會重新載入資料。",
    "en": "Keep the app open. Data will reload when complete."
  },
  {
    "id": "m0244",
    "zh": "未能開啟本機資料",
    "en": "Could not open local data"
  },
  {
    "id": "m0245",
    "zh": "重新嘗試",
    "en": "Try again"
  },
  {
    "id": "m0246",
    "zh": "備份包含不支援的路徑或檔案，未還原。",
    "en": "The backup contains an unsupported path or file. Nothing was restored."
  },
  {
    "id": "m0247",
    "zh": "備份結構不完整。",
    "en": "Backup structure is incomplete."
  },
  {
    "id": "m0248",
    "zh": "備份讀取未完成。",
    "en": "Backup could not be fully read."
  },
  {
    "id": "m0249",
    "zh": "備份大小超出支援範圍（最多 256 MB）。",
    "en": "Backup exceeds the supported size (256 MB maximum)."
  },
  {
    "id": "m0250",
    "zh": "備份 ZIP 目錄無效或版本不支援。",
    "en": "Invalid ZIP directory or unsupported backup version."
  },
  {
    "id": "m0251",
    "zh": "備份含不支援的壓縮、連結或重複／異常條目。",
    "en": "The backup contains unsupported compression, links, duplicate or invalid entries."
  },
  {
    "id": "m0252",
    "zh": "備份檔名無效。",
    "en": "Invalid backup filename."
  },
  {
    "id": "m0253",
    "zh": "備份含重複檔案。",
    "en": "The backup contains duplicate files."
  },
  {
    "id": "m0254",
    "zh": "備份內容超出安全大小限制。",
    "en": "Backup contents exceed safe size limits."
  },
  {
    "id": "m0255",
    "zh": "備份本機條目與目錄不符。",
    "en": "Local backup entries do not match the directory."
  },
  {
    "id": "m0256",
    "zh": "備份檔案描述不完整。",
    "en": "Backup file descriptor is incomplete."
  },
  {
    "id": "m0257",
    "zh": "備份檔案大小不符。",
    "en": "Backup file sizes do not match."
  },
  {
    "id": "m0258",
    "zh": "備份條目重疊。",
    "en": "Backup entries overlap."
  },
  {
    "id": "m0259",
    "zh": "備份缺少清單或資料庫。",
    "en": "The backup is missing its manifest or database."
  },
  {
    "id": "m0260",
    "zh": "備份檔案校驗失敗，未還原。",
    "en": "Backup file verification failed. Nothing was restored."
  },
  {
    "id": "m0261",
    "zh": "備份資料庫版本不支援；較新版本請先更新 App。",
    "en": "Unsupported database version. Update the app before using a newer backup."
  },
  {
    "id": "m0262",
    "zh": "備份資料庫結構不支援。",
    "en": "Unsupported backup database structure."
  },
  {
    "id": "m0263",
    "zh": "備份含未知資料表、觸發器或不支援的結構；未執行備份 SQL。",
    "en": "Unknown tables, triggers or unsupported structures were found. No backup SQL was executed."
  },
  {
    "id": "m0264",
    "zh": "備份設定包含不支援的欄位（不匯入購買權益）。",
    "en": "Backup settings contain unsupported fields. Purchase entitlements are not imported."
  },
  {
    "id": "m0265",
    "zh": "備份收款快照不一致。",
    "en": "Backup payment snapshots are inconsistent."
  },
  {
    "id": "m0266",
    "zh": "備份 SQLite 完整性或關聯校驗失敗。",
    "en": "SQLite integrity or relationship verification failed."
  },
  {
    "id": "m0267",
    "zh": "備份記錄超出目前可安全還原的上限。",
    "en": "Backup records exceed the current safe restore limit."
  },
  {
    "id": "m0268",
    "zh": "備份含非安全整數。",
    "en": "The backup contains unsafe integers."
  },
  {
    "id": "m0269",
    "zh": "備份文字資料過大。",
    "en": "Backup text data is too large."
  },
  {
    "id": "m0270",
    "zh": "只支援完整的單店舖本機檔案。",
    "en": "Only complete single-shop local profiles are supported."
  },
  {
    "id": "m0271",
    "zh": "備份檔案設定無效。",
    "en": "Invalid backup profile settings."
  },
  {
    "id": "m0272",
    "zh": "備份含不一致的店舖歸屬。",
    "en": "Backup shop ownership is inconsistent."
  },
  {
    "id": "m0273",
    "zh": "備份累計還原記錄無效。",
    "en": "Invalid cumulative restore records."
  },
  {
    "id": "m0274",
    "zh": "備份缺少目前累計用量的還原依據。",
    "en": "The backup lacks evidence for its cumulative usage."
  },
  {
    "id": "m0275",
    "zh": "備份累計用量與建立記錄無法校驗；未重設額度。",
    "en": "Cumulative usage and creation records could not be verified. Allowance was not reset."
  },
  {
    "id": "m0276",
    "zh": "備份訂單編號、建立記錄或商品順序不一致。",
    "en": "Order numbers, creation records or item ordering are inconsistent."
  },
  {
    "id": "m0277",
    "zh": "備份訂單金額校驗失敗。",
    "en": "Backup order amount verification failed."
  },
  {
    "id": "m0278",
    "zh": "備份草稿格式不支援。",
    "en": "Unsupported backup draft format."
  },
  {
    "id": "m0279",
    "zh": "備份草稿商品無效。",
    "en": "Invalid draft items in backup."
  },
  {
    "id": "m0280",
    "zh": "備份草稿資料無效。",
    "en": "Invalid draft data in backup."
  },
  {
    "id": "m0281",
    "zh": "草稿收款歸屬無效。",
    "en": "Draft payment ownership is invalid."
  },
  {
    "id": "m0282",
    "zh": "備份常用商品名稱或單價無效。",
    "en": "Invalid saved product name or price in backup."
  },
  {
    "id": "m0283",
    "zh": "備份收款圖片記錄無效。",
    "en": "Invalid payment image record in backup."
  },
  {
    "id": "m0284",
    "zh": "備份 PNG 記錄無效。",
    "en": "Invalid PNG record in backup."
  },
  {
    "id": "m0285",
    "zh": "備份圖片記錄不完整或路徑無效。",
    "en": "Image records are incomplete or paths are invalid."
  },
  {
    "id": "m0286",
    "zh": "備份圖片數量或總大小超出限制。",
    "en": "Image count or total size exceeds the limit."
  },
  {
    "id": "m0287",
    "zh": "備份缺少原有本機檔案，未建立空白資料。",
    "en": "An existing local file is missing. No empty replacement was created."
  },
  {
    "id": "m0288",
    "zh": "還原暫存目錄無效。",
    "en": "Invalid restore staging directory."
  },
  {
    "id": "m0289",
    "zh": "本機觸發器名稱無效。",
    "en": "Invalid local trigger name."
  },
  {
    "id": "m0290",
    "zh": "備份欄位名稱無效。",
    "en": "Invalid backup column name."
  },
  {
    "id": "m0291",
    "zh": "儲存 OrderMori 備份",
    "en": "Save OrderMori backup"
  },
  {
    "id": "m0292",
    "zh": "備份 Manifest 無法讀取。",
    "en": "Could not read backup manifest."
  },
  {
    "id": "m0293",
    "zh": "備份格式版本或 Manifest 不支援。",
    "en": "Unsupported backup format version or manifest."
  },
  {
    "id": "m0294",
    "zh": "備份摘要含不支援欄位。",
    "en": "Backup summary contains unsupported fields."
  },
  {
    "id": "m0295",
    "zh": "備份清單無效。",
    "en": "Invalid backup file manifest."
  },
  {
    "id": "m0296",
    "zh": "備份清單與實際檔案不符。",
    "en": "The manifest does not match the actual files."
  },
  {
    "id": "m0297",
    "zh": "備份常用商品摘要與資料庫不符。",
    "en": "Product summary does not match the backup database."
  },
  {
    "id": "m0298",
    "zh": "備份摘要與資料庫實際內容不符。",
    "en": "Backup summary does not match the database contents."
  },
  {
    "id": "m0299",
    "zh": "必要圖片缺失或 SHA-256 校驗失敗；未進行部分還原。",
    "en": "A required image is missing or failed SHA-256 verification. No partial restore was performed."
  },
  {
    "id": "m0300",
    "zh": "圖片格式與檔案記錄不符。",
    "en": "Image format does not match its file record."
  },
  {
    "id": "m0301",
    "zh": "圖片尺寸校驗失敗。",
    "en": "Image dimension verification failed."
  },
  {
    "id": "m0302",
    "zh": "目前只支援 iOS 本機備份與還原。",
    "en": "Local backup and restore currently supports iOS only."
  },
  {
    "id": "m0303",
    "zh": "可用空間不足，未變更原資料。請騰出空間後重試。",
    "en": "Not enough free storage. Original data is unchanged. Free up space and retry."
  },
  {
    "id": "m0304",
    "zh": "備份資料庫檔案無效。",
    "en": "Invalid backup database file."
  },
  {
    "id": "m0305",
    "zh": "備份資料庫 SHA-256 不符。",
    "en": "Backup database SHA-256 does not match."
  },
  {
    "id": "m0306",
    "zh": "Manifest 與資料庫版本不符。",
    "en": "Manifest and database versions do not match."
  },
  {
    "id": "m0307",
    "zh": "資料庫圖片引用與備份清單不符。",
    "en": "Database image references do not match the backup manifest."
  },
  {
    "id": "m0308",
    "zh": "備份 SHA-256 校驗失敗。",
    "en": "Backup SHA-256 verification failed."
  },
  {
    "id": "m0309",
    "zh": "此 Development Build 尚未包含檔案選擇器，請重新構建 App 後再試。",
    "en": "This Development Build does not include the document picker. Rebuild the app and retry."
  },
  {
    "id": "m0310",
    "zh": "請選擇 OrderMori 的 .ordermori 或 .ordermori.zip 備份檔案。",
    "en": "Choose an OrderMori .ordermori or .ordermori.zip backup file."
  },
  {
    "id": "m0311",
    "zh": "備份超過 256 MB 或無法讀取。",
    "en": "The backup exceeds 256 MB or cannot be read."
  },
  {
    "id": "m0312",
    "zh": "備份暫存已失效，請重新建立。",
    "en": "The temporary backup has expired. Create it again."
  },
  {
    "id": "m0313",
    "zh": "已建立的備份包遺失或校驗失敗，請重新建立。",
    "en": "The generated backup is missing or failed verification. Create it again."
  },
  {
    "id": "m0314",
    "zh": "系統檔案分享目前不可用，請稍後重試。",
    "en": "System file sharing is unavailable. Please retry later."
  },
  {
    "id": "m0315",
    "zh": "系統面板已關閉。請確認你已選擇「儲存到檔案」並完成儲存；App 無法確認外部儲存結果。",
    "en": "The system panel closed. Check that you chose “Save to Files” and completed saving. The app cannot confirm external saving."
  },
  {
    "id": "m0316",
    "zh": "備份預覽已失效，請重新選擇。",
    "en": "The backup preview has expired. Select the file again."
  },
  {
    "id": "m0317",
    "zh": "本機備份或還原未能完成，未清除原資料。請檢查檔案及可用空間後重試。",
    "en": "Local backup or restore failed. Original data was not cleared. Check the file and free storage, then retry."
  },
  {
    "id": "m0318",
    "zh": "本機圖片目錄記錄無效，未清除資料。",
    "en": "Invalid local media directory record. Data was not cleared."
  },
  {
    "id": "m0319",
    "zh": "已還原圖片目錄無法讀取；請保留資料並重試，App 不會建立空白檔案。",
    "en": "The restored image directory cannot be read. Keep your data and retry; the app will not create empty files."
  },
  {
    "id": "m0320",
    "zh": "付款通知設定結構不完整，未重建或清除資料。請保留原檔並回報。",
    "en": "Payment notice settings have an incomplete schema. No data was rebuilt or cleared. Keep the original files and report this issue."
  },
  {
    "id": "m0321",
    "zh": "此 Development Build 尚未包含分享或照片元件，請重新構建 App 後再試。",
    "en": "This Development Build does not include sharing or photo modules. Rebuild the app and retry."
  },
  {
    "id": "m0322",
    "zh": "目前只開放 iOS 圖片分享與相簿儲存。",
    "en": "Image sharing and photo library saving currently supports iOS only."
  },
  {
    "id": "m0323",
    "zh": "分享付款通知",
    "en": "Share payment notice"
  },
  {
    "id": "m0324",
    "zh": "付款通知檔案路徑無效。",
    "en": "Invalid payment notice file path."
  },
  {
    "id": "m0325",
    "zh": "找不到完整 PNG 檔案，請重新產生。",
    "en": "A complete PNG file could not be found. Generate it again."
  },
  {
    "id": "m0326",
    "zh": "PNG 檔尾不完整，未保存半成品。",
    "en": "The PNG ending is incomplete. No partial file was saved."
  },
  {
    "id": "m0327",
    "zh": "圖片解碼尺寸與 PNG 檔頭不一致。",
    "en": "Decoded image dimensions do not match the PNG header."
  },
  {
    "id": "m0328",
    "zh": "訂單或通知設定已更新，請重新產生預覽。",
    "en": "The order or notice settings changed. Regenerate the preview."
  },
  {
    "id": "m0329",
    "zh": "已離開頁面，未保存此次輸出。",
    "en": "You left the screen. This output was not saved."
  },
  {
    "id": "m0330",
    "zh": "PNG 寬度並非 1080 px，未保存。",
    "en": "PNG width is not 1080 px. It was not saved."
  },
  {
    "id": "m0331",
    "zh": "PNG 複製完整性檢查失敗，未保存。",
    "en": "PNG copy verification failed. It was not saved."
  },
  {
    "id": "m0332",
    "zh": "PNG 未能安全保存，請檢查裝置空間後重試。訂單、額度及原圖未變更。",
    "en": "PNG could not be saved safely. Check device storage and retry. The order, allowance and original image are unchanged."
  },
  {
    "id": "m0333",
    "zh": "付款通知檔案已缺失或改變，不會用另一張圖片替代。",
    "en": "The payment notice file is missing or changed. No other image will be substituted."
  },
  {
    "id": "m0334",
    "zh": "收款圖片路徑不完整。",
    "en": "The payment image path is incomplete."
  },
  {
    "id": "m0335",
    "zh": "只接受由系統選圖匯入的本機圖片。",
    "en": "Only local images imported through the system picker are accepted."
  },
  {
    "id": "m0336",
    "zh": "找不到收款圖片，請重新匯入官方原圖。",
    "en": "Payment image not found. Import the official original again."
  },
  {
    "id": "m0337",
    "zh": "圖片超過 20 MB，請使用較小的官方 PNG 或 JPEG 原圖；App 不會壓縮付款碼。",
    "en": "The image exceeds 20 MB. Use a smaller official PNG or JPEG original. The app does not compress payment codes."
  },
  {
    "id": "m0338",
    "zh": "只支援 PNG 或 JPEG 官方原圖；不會轉換 HEIC、GIF 或其他格式。",
    "en": "Only official PNG or JPEG originals are supported. HEIC, GIF and other formats will not be converted."
  },
  {
    "id": "m0339",
    "zh": "圖片尺寸過大或無法讀取，請重新匯入適合手機使用的官方原圖。",
    "en": "The image is too large or unreadable. Import an official original suitable for mobile use."
  },
  {
    "id": "m0340",
    "zh": "未能選取或讀取圖片。請檢查系統照片存取設定，再選擇官方 PNG 或 JPEG 原圖。",
    "en": "Could not select or read the image. Check photo access settings and choose an official PNG or JPEG original."
  },
  {
    "id": "m0341",
    "zh": "圖片複製或完整性檢查失敗，原有收款資料未變更。",
    "en": "Image copy or integrity verification failed. Existing payment details are unchanged."
  },
  {
    "id": "m0342",
    "zh": "正在備份或還原，請稍候再操作。",
    "en": "Backup or restore is in progress. Please wait before trying again."
  },
  {
    "id": "m0343",
    "zh": "資料操作正在進行，請稍候。",
    "en": "A data operation is in progress. Please wait."
  },
  {
    "id": "m0344",
    "zh": "本機檔案設定不完整，未清除任何資料。",
    "en": "Local profile settings are incomplete. No data was cleared."
  },
  {
    "id": "m0345",
    "zh": "此資料由較新版本建立，請更新 App；不會重建或刪除資料。",
    "en": "This data was created by a newer version. Update the app. Data will not be rebuilt or deleted."
  },
  {
    "id": "m0346",
    "zh": "既有本機檔案設定缺失；不會重設店舖或免費額度。",
    "en": "Existing local profile settings are missing. Shop details and Free allowance will not be reset."
  },
  {
    "id": "m0347",
    "zh": "這件常用商品已移除，請重新選擇。",
    "en": "This saved product was removed. Choose again."
  },
  {
    "id": "m0348",
    "zh": "商品已更新，請核對最新名稱及單價後重新選擇。",
    "en": "This product changed. Check the current name and price, then select it again."
  },
  {
    "id": "m0349",
    "zh": "商品已更新或移除，請重新開啟。你的輸入仍保留。",
    "en": "This product changed or was removed. Reopen it. Your input is kept."
  },
  {
    "id": "m0350",
    "zh": "已有同名常用商品；你可以保留另一件，不會覆蓋原商品。",
    "en": "A saved product with this name already exists. You can keep a separate product; the original will not be overwritten."
  },
  {
    "id": "m0351",
    "zh": "商品已更新或移除，請重新開啟後再操作。",
    "en": "This product changed or was removed. Reopen it before trying again."
  },
  {
    "id": "m0352",
    "zh": "請填寫 1 至 80 個字符的店舖名稱。",
    "en": "Enter a shop name of 1–80 characters."
  },
  {
    "id": "m0353",
    "zh": "店舖簡介最多 500 個字符。",
    "en": "Shop descriptions can contain up to 500 characters."
  },
  {
    "id": "m0354",
    "zh": "收款圖片資料不完整或不屬於這間店舖。",
    "en": "Payment image details are incomplete or do not belong to this shop."
  },
  {
    "id": "m0355",
    "zh": "收款圖片未能完整保存，未變更原有設定。",
    "en": "The payment image could not be saved completely. Existing settings are unchanged."
  },
  {
    "id": "m0356",
    "zh": "收款設定已更新，請返回列表重新開啟。",
    "en": "Payment settings changed. Return to the list and reopen them."
  },
  {
    "id": "m0357",
    "zh": "圖片不屬於此收款方式，未變更設定。",
    "en": "This image does not belong to this payment method. Settings are unchanged."
  },
  {
    "id": "m0358",
    "zh": "請先完成並核對收款資料，再設為預設。",
    "en": "Complete and check payment details before setting a default."
  },
  {
    "id": "m0359",
    "zh": "收款資料格式或店舖歸屬不一致，未覆寫原資料。",
    "en": "Payment format or shop ownership is inconsistent. Original data was not overwritten."
  },
  {
    "id": "m0360",
    "zh": "所選收款資料不完整，請重新選擇。",
    "en": "Selected payment details are incomplete. Choose again."
  },
  {
    "id": "m0361",
    "zh": "找不到所選收款設定，請重新選擇。",
    "en": "Selected payment settings were not found. Choose again."
  },
  {
    "id": "m0362",
    "zh": "收款圖片歸屬不一致。",
    "en": "Payment image ownership is inconsistent."
  },
  {
    "id": "m0363",
    "zh": "訂單或通知設定已更新，請重新開啟。",
    "en": "The order or notice settings changed. Reopen them."
  },
  {
    "id": "m0364",
    "zh": "對外快照已鎖定，不能改寫通知設定。",
    "en": "Customer-facing snapshots are locked. Notice settings cannot be overwritten."
  },
  {
    "id": "m0365",
    "zh": "通知設定無效。",
    "en": "Invalid notice settings."
  },
  {
    "id": "m0366",
    "zh": "備註已改變，請重新核對是否提供給客人。",
    "en": "The note changed. Check again whether it should be shown to the customer."
  },
  {
    "id": "m0367",
    "zh": "請先明確確認客戶可見備註。",
    "en": "Explicitly confirm the customer-visible note first."
  },
  {
    "id": "m0368",
    "zh": "只可明確補齊仍可編輯、且缺少名稱的訂單；原有快照未變更。",
    "en": "Only editable orders missing a shop name can have their snapshot explicitly completed. Original snapshots are unchanged."
  },
  {
    "id": "m0369",
    "zh": "請先到我的店舖儲存名稱。",
    "en": "Save a shop name in My Shop first."
  },
  {
    "id": "m0370",
    "zh": "店舖資料已改變，請重新核對後再補齊快照。",
    "en": "Shop details changed. Check them again before completing the snapshot."
  },
  {
    "id": "m0371",
    "zh": "已離開頁面或 App 不在前景，未保存此次輸出。",
    "en": "You left the screen or the app is not in the foreground. This output was not saved."
  },
  {
    "id": "m0372",
    "zh": "產生期間訂單或通知設定已改變，未保存過期圖片。",
    "en": "The order or notice settings changed during generation. The outdated image was not saved."
  },
  {
    "id": "m0373",
    "zh": "付款通知檔案資料無效。",
    "en": "Invalid payment notice file details."
  },
  {
    "id": "m0374",
    "zh": "草稿格式不支援，未覆寫原資料。",
    "en": "Unsupported draft format. Original data was not overwritten."
  },
  {
    "id": "m0375",
    "zh": "草稿店舖歸屬不一致。",
    "en": "Draft shop ownership is inconsistent."
  },
  {
    "id": "m0377",
    "zh": "草稿已轉換或關閉，請返回訂單列表。",
    "en": "This draft was converted or closed. Return to the order list."
  },
  {
    "id": "m0379",
    "zh": "訂單編號已超出安全範圍。",
    "en": "The order number exceeds the safe range."
  },
  {
    "id": "m0381",
    "zh": "找不到此訂單，未變更任何資料。",
    "en": "Order not found. No data was changed."
  },
  {
    "id": "m0382",
    "zh": "訂單已更新，請返回詳情重新開啟。",
    "en": "The order changed. Return to its details and reopen it."
  },
  {
    "id": "m0383",
    "zh": "此訂單金額及對外資料已鎖定，不能覆寫。",
    "en": "This order’s amounts and customer-facing details are locked and cannot be overwritten."
  },
  {
    "id": "m0384",
    "zh": "訂單已更新，請重新核對狀態。",
    "en": "The order changed. Check its status again."
  },
  {
    "id": "m0385",
    "zh": "請填寫 1 至 120 個字符的商品名稱，並移除換行。",
    "en": "Enter a product name of 1–120 characters without line breaks."
  },
  {
    "id": "m0386",
    "zh": "請輸入非負單價，最多兩位小數，並保持在安全金額範圍內。",
    "en": "Enter a non-negative price with at most two decimal places, within the safe amount range."
  },
  {
    "id": "m0387",
    "zh": "請檢查商品名稱及單價。",
    "en": "Check the product name and price."
  },
  {
    "id": "m0388",
    "zh": "商品單價無效。",
    "en": "Invalid product price."
  },
  {
    "id": "m0389",
    "zh": "商品資料無效，請重新選擇。",
    "en": "Invalid product details. Choose again."
  },
  {
    "id": "m0390",
    "zh": "商品行標識重複，請重試。",
    "en": "Duplicate item row identifier. Please retry."
  },
  {
    "id": "m0391",
    "zh": "本機資料操作未能完成，請重試。資料不會因此自動清除。",
    "en": "The local data operation failed. Please retry. Your data will not be cleared automatically."
  },
  {
    "id": "m0392",
    "zh": "請輸入非負金額，最多兩位小數。",
    "en": "Enter a non-negative amount with at most two decimal places."
  },
  {
    "id": "m0393",
    "zh": "金額超出可安全計算的範圍。",
    "en": "The amount exceeds the safe calculation range."
  },
  {
    "id": "m0394",
    "zh": "請填寫 IG 用戶名、買家稱呼或客戶代號。",
    "en": "Enter an IG username, buyer name or customer reference."
  },
  {
    "id": "m0395",
    "zh": "買家標識最多 120 個字符。",
    "en": "Buyer identifiers can contain up to 120 characters."
  },
  {
    "id": "m0396",
    "zh": "每張訂單需有 1 至 20 項商品。",
    "en": "Each order needs 1–20 items."
  },
  {
    "id": "m0397",
    "zh": "商品標識重複，請重新開啟草稿。",
    "en": "Duplicate item identifier. Reopen the draft."
  },
  {
    "id": "m0398",
    "zh": "請填寫商品名稱。",
    "en": "Enter a product name."
  },
  {
    "id": "m0399",
    "zh": "商品名稱最多 120 個字符，請自行調整，不會自動截斷。",
    "en": "Product names can contain up to 120 characters. Edit it yourself; it will not be truncated automatically."
  },
  {
    "id": "m0400",
    "zh": "數量需為 1 至 999 的整數。",
    "en": "Quantity must be a whole number from 1 to 999."
  },
  {
    "id": "m0401",
    "zh": "商品金額超出安全範圍。",
    "en": "Item amount exceeds the safe range."
  },
  {
    "id": "m0402",
    "zh": "請選擇有效配送方式。",
    "en": "Choose a valid delivery method."
  },
  {
    "id": "m0403",
    "zh": "此配送方式的商家運費必須為 0。",
    "en": "Shipping charged by the shop must be 0 for this delivery method."
  },
  {
    "id": "m0404",
    "zh": "折扣不能超過商品小計，亦不能抵扣運費。",
    "en": "Discount cannot exceed the item subtotal or reduce shipping charges."
  },
  {
    "id": "m0405",
    "zh": "訂單總額超出安全範圍。",
    "en": "Order total exceeds the safe range."
  },
  {
    "id": "m0406",
    "zh": "正式訂單應付總額必須大於 0。",
    "en": "A saved order’s total due must be greater than 0."
  },
  {
    "id": "m0407",
    "zh": "訂單備註最多 500 個字符，請自行調整。",
    "en": "Order notes can contain up to 500 characters. Please shorten the note."
  },
  {
    "id": "m0408",
    "zh": "請檢查並修正標示的欄位。",
    "en": "Check and correct the highlighted fields."
  },
  {
    "id": "m0409",
    "zh": "目前訂單狀態不允許此操作，請重新載入。",
    "en": "The current order status does not allow this action. Reload its details."
  },
  {
    "id": "m0410",
    "zh": "請填寫原因或退款說明。",
    "en": "Enter a reason or refund explanation."
  },
  {
    "id": "m0411",
    "zh": "說明最多 500 個字符。",
    "en": "Explanations can contain up to 500 characters."
  },
  {
    "id": "m0412",
    "zh": "黑白極簡",
    "en": "Editorial Minimal"
  },
  {
    "id": "m0413",
    "zh": "韓系柔和",
    "en": "Soft Korean"
  },
  {
    "id": "m0414",
    "zh": "已取消訂單不能產生新的付款通知。",
    "en": "Cancelled orders cannot generate new payment notices."
  },
  {
    "id": "m0415",
    "zh": "已付款或已退款訂單不能產生新的付款通知；已有檔案只供歷史查看。",
    "en": "Paid or refunded orders cannot generate new payment notices. Existing files are for historical viewing only."
  },
  {
    "id": "m0416",
    "zh": "已履約訂單不能再次產生付款請求。",
    "en": "Fulfilled orders cannot generate another payment request."
  },
  {
    "id": "m0417",
    "zh": "訂單尚未保存店舖名稱快照，請明確補齊後再產生。",
    "en": "This order has no saved shop name snapshot. Explicitly complete it before generating a notice."
  },
  {
    "id": "m0418",
    "zh": "訂單備註已改變，請重新確認客戶可見備註，或取消包含備註。",
    "en": "The order note changed. Reconfirm the customer-visible note or exclude it."
  },
  {
    "id": "m0419",
    "zh": "此訂單沒有收款快照，請修改訂單並明確選擇已確認的收款方式。",
    "en": "This order has no payment snapshot. Edit it and explicitly select a confirmed payment method."
  },
  {
    "id": "m0420",
    "zh": "收款快照缺少有效的商家確認紀錄，請明確重新選擇並儲存。",
    "en": "The payment snapshot lacks a valid merchant confirmation. Explicitly select and save a payment method again."
  },
  {
    "id": "m0421",
    "zh": "收款快照不一致，請重新開啟。",
    "en": "The payment snapshot is inconsistent. Reopen it."
  },
  {
    "id": "m0422",
    "zh": "付款通知設定不支援。",
    "en": "Unsupported payment notice settings."
  },
  {
    "id": "m0423",
    "zh": "已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。",
    "en": "Saved item or amount data is inconsistent. Output stopped; amounts will not be recalculated and content will not be cropped."
  },
  {
    "id": "m0424",
    "zh": "原收款圖片不可用，不能換成店舖最新圖片。",
    "en": "The original payment image is unavailable. The shop’s latest image cannot be substituted."
  },
  {
    "id": "m0425",
    "zh": "順豐運費到付 · 運費另付予順豐，不計入本單應付總額",
    "en": "SF Express freight collect · Paid separately to SF; excluded from this order’s total"
  },
  {
    "id": "m0426",
    "zh": "自訂配送 · 運費由商家收取",
    "en": "Custom delivery · Shipping charged by the shop"
  },
  {
    "id": "m0427",
    "zh": "金額必須為非負整數分。",
    "en": "Amounts must be non-negative integer cents."
  },
  {
    "id": "m0428",
    "zh": "付款通知 / Payment Notice",
    "en": "Payment Notice"
  },
  {
    "id": "m0429",
    "zh": "感謝你的支持",
    "en": "Thank you for your support"
  },
  {
    "id": "m0430",
    "zh": "買家",
    "en": "Buyer"
  },
  {
    "id": "m0431",
    "zh": "商品",
    "en": "Product"
  },
  {
    "id": "m0432",
    "zh": "數量",
    "en": "Quantity"
  },
  {
    "id": "m0433",
    "zh": "金額",
    "en": "Amount"
  },
  {
    "id": "m0434",
    "zh": "商品小計",
    "en": "Item subtotal"
  },
  {
    "id": "m0435",
    "zh": "請使用 FPS 轉數快付款",
    "en": "Pay with FPS"
  },
  {
    "id": "m0436",
    "zh": "請使用 PayMe 付款",
    "en": "Pay with PayMe"
  },
  {
    "id": "m0437",
    "zh": "銀行轉帳資料",
    "en": "Bank transfer details"
  },
  {
    "id": "m0438",
    "zh": "付款後請通知商家核對。",
    "en": "Notify the shop after payment so they can check it."
  },
  {
    "id": "m0439",
    "zh": "僅供付款通知，並非正式收據或已收款確認。App 不驗證到帳。",
    "en": "A payment notice only, not a receipt or confirmation of payment. The app does not verify receipt of funds."
  },
  {
    "id": "m0440",
    "zh": "固定折扣",
    "en": "Fixed discount"
  },
  {
    "id": "m0441",
    "zh": "商家收取運費",
    "en": "Shipping charged by shop"
  },
  {
    "id": "m0442",
    "zh": "給客人的備註",
    "en": "Customer-visible note"
  },
  {
    "id": "m0443",
    "zh": "已關聯 FPS 的電話",
    "en": "Phone linked to FPS"
  },
  {
    "id": "m0444",
    "zh": "已關聯 FPS 的電郵",
    "en": "Email linked to FPS"
  },
  {
    "id": "m0445",
    "zh": "銀行",
    "en": "Bank"
  },
  {
    "id": "m0446",
    "zh": "收款人",
    "en": "Account holder"
  },
  {
    "id": "m0447",
    "zh": "銀行帳號",
    "en": "Bank account number"
  },
  {
    "id": "m0448",
    "zh": "商家提供的官方收款圖片",
    "en": "Official payment image supplied by merchant"
  },
  {
    "id": "m0449",
    "zh": "收款碼可能包含固定金額，請核對收款對象及本單金額是否適用。",
    "en": "The payment code may include a fixed amount. Check the recipient and whether it applies to this order’s amount."
  },
  {
    "id": "m0450",
    "zh": "通知設定操作未完成，請重試；如再次失敗，請提供開發診斷。",
    "en": "Notice settings could not be completed. Retry; if it fails again, provide development diagnostics."
  },
  {
    "id": "m0451",
    "zh": "通知設定結構未能確認，未清除或重建資料。請提供開發診斷。",
    "en": "Notice settings schema could not be verified. No data was cleared or rebuilt. Provide development diagnostics."
  },
  {
    "id": "m0452",
    "zh": "通知設定升級未完成，未清除原資料。請提供開發診斷。",
    "en": "Notice settings upgrade did not complete. Original data was not cleared. Provide development diagnostics."
  },
  {
    "id": "m0453",
    "zh": "通知設定未能讀取，尚未開始繪製所選模板。請重試。",
    "en": "Notice settings could not be read. The selected template has not started rendering. Retry."
  },
  {
    "id": "m0454",
    "zh": "通知設定未能寫入，尚未產生所選模板。請提供開發診斷。",
    "en": "Notice settings could not be written. The selected template has not been generated. Provide development diagnostics."
  },
  {
    "id": "m0455",
    "zh": "通知設定交易未能開始，請重試。",
    "en": "Notice settings transaction could not start. Please retry."
  },
  {
    "id": "m0456",
    "zh": "通知設定交易未能完成，請提供開發診斷。",
    "en": "Notice settings transaction could not finish. Provide development diagnostics."
  },
  {
    "id": "m0457",
    "zh": "本機 PNG 記錄未能讀取，未刪除歷史檔案。請重試。",
    "en": "Local PNG records could not be read. Historical files were not deleted. Retry."
  },
  {
    "id": "m0458",
    "zh": "此模板未能完成繪製，請重試並回報模板名稱。",
    "en": "This template could not finish rendering. Retry and report the template name."
  },
  {
    "id": "m0459",
    "zh": "通知佈局尚未完整就緒，請重試預覽。",
    "en": "The notice layout is not fully ready. Retry the preview."
  },
  {
    "id": "m0460",
    "zh": "收款圖片或模板裝飾未就緒，未產生 PNG。",
    "en": "Payment image or template decoration is not ready. No PNG was generated."
  },
  {
    "id": "m0461",
    "zh": "view-shot 未能擷取此通知，請重試並回報模板及商品項數。",
    "en": "view-shot could not capture this notice. Retry and report the template and item count."
  },
  {
    "id": "m0462",
    "zh": "PNG 完整性檢查失敗，未將此圖視為有效預覽。",
    "en": "PNG integrity verification failed. This image was not accepted as a valid preview."
  },
  {
    "id": "m0463",
    "zh": "臨時 PNG 未能完整讀取，請重新產生。",
    "en": "The temporary PNG could not be read completely. Generate it again."
  },
  {
    "id": "m0464",
    "zh": "目前 PNG 預覽未能讀取，請重新產生。",
    "en": "The current PNG preview could not be read. Generate it again."
  },
  {
    "id": "m0465",
    "zh": "PNG 未能保存到本機，原訂單及歷史圖片未變更。",
    "en": "PNG could not be saved locally. The original order and historical images are unchanged."
  },
  {
    "id": "m0466",
    "zh": "此 PNG 的模板或訂單快照已過時，僅供歷史查看。請返回付款通知產生目前版本。",
    "en": "This PNG’s template or order snapshot is outdated and can only be viewed as history. Generate the current version from Payment notice."
  },
  {
    "id": "m0467",
    "zh": "此 PNG 不再屬於目前訂單的本機記錄，未匯出。",
    "en": "This PNG no longer belongs to the order’s current local records. It was not exported."
  },
  {
    "id": "m0468",
    "zh": "只可匯出已核對的本機 PNG 檔案。",
    "en": "Only verified local PNG files can be exported."
  },
  {
    "id": "m0469",
    "zh": "核對期間訂單或圖片已改變，請重新開啟付款通知。",
    "en": "The order or image changed during verification. Reopen Payment notice."
  },
  {
    "id": "m0470",
    "zh": "圖片操作正在進行，請稍候。",
    "en": "An image operation is in progress. Please wait."
  },
  {
    "id": "m0471",
    "zh": "請返回此頁後再匯出圖片。",
    "en": "Return to this screen before exporting the image."
  },
  {
    "id": "m0472",
    "zh": "此裝置目前無法開啟系統分享面板，請稍後重試。",
    "en": "The system share sheet is unavailable on this device. Please retry later."
  },
  {
    "id": "m0473",
    "zh": "未獲允許新增相片。請到系統設定允許 OrderMori 儲存圖片，再重試。",
    "en": "Permission to add photos was not granted. Allow OrderMori to save images in system settings, then retry."
  },
  {
    "id": "m0474",
    "zh": "分享面板已關閉；未確認是否傳送。",
    "en": "Share sheet closed. Sending was not confirmed."
  },
  {
    "id": "m0475",
    "zh": "未能完成系統分享，請重試。本機 PNG 仍保留。",
    "en": "System sharing failed. Please retry. The local PNG is still kept."
  },
  {
    "id": "m0476",
    "zh": "圖片未能儲存至相簿，請檢查權限及裝置空間後重試。本機 PNG 仍保留。",
    "en": "Could not save the image to Photos. Check permission and free storage, then retry. The local PNG is still kept."
  },
  {
    "id": "m0477",
    "zh": "PNG 編碼或尺寸不在目前可安全驗證的範圍，未保存；請回報裝置及圖片尺寸。",
    "en": "PNG encoding or dimensions exceed the current safe verification range. The file was not saved. Report the device and image dimensions."
  },
  {
    "id": "m0478",
    "zh": "PNG 解碼內容超出宣告高度。",
    "en": "Decoded PNG content exceeds its declared height."
  },
  {
    "id": "m0479",
    "zh": "PNG 濾波資料損壞。",
    "en": "PNG filter data is corrupt."
  },
  {
    "id": "m0480",
    "zh": "PNG 區塊未完整寫入。",
    "en": "PNG chunks were not written completely."
  },
  {
    "id": "m0481",
    "zh": "PNG 區塊長度損壞。",
    "en": "PNG chunk length is corrupt."
  },
  {
    "id": "m0482",
    "zh": "PNG 內容被截斷。",
    "en": "PNG content is truncated."
  },
  {
    "id": "m0483",
    "zh": "PNG 壓縮資料損壞，未保存。",
    "en": "PNG compressed data is corrupt. The file was not saved."
  },
  {
    "id": "m0484",
    "zh": "PNG 完整性校驗失敗。",
    "en": "PNG integrity verification failed."
  },
  {
    "id": "m0485",
    "zh": "PNG 檔尾異常。",
    "en": "Invalid PNG ending."
  },
  {
    "id": "m0486",
    "zh": "PNG 解碼未完成，可能為半成品或空白截圖。",
    "en": "PNG decoding did not complete. It may be partial or blank."
  },
  {
    "id": "m0487",
    "zh": "擷取結果沒有可見內容，已拒絕空白圖片。",
    "en": "The capture has no visible content. The blank image was rejected."
  },
  {
    "id": "m0488",
    "zh": "%{v0}未見完整可見內容，可能被裁切；未保存此圖片。",
    "en": "%{v0} is not fully visible and may be cropped. This image was not saved."
  },
  {
    "id": "m0489",
    "zh": "完整佈局尚未就緒。",
    "en": "The full layout is not ready."
  },
  {
    "id": "m0490",
    "zh": "此通知預計高 %{v0} px，超出目前單張位圖安全預算。未裁切內容；請回報此訂單的項數及尺寸以便修復。",
    "en": "This notice is expected to be %{v0} px tall, exceeding the current single-bitmap safety budget. Content was not cropped. Report the item count and dimensions so this can be fixed."
  },
  {
    "id": "m0491",
    "zh": "未取得有效 PNG 檔頭。",
    "en": "No valid PNG header was found."
  },
  {
    "id": "m0492",
    "zh": "PNG 尺寸欄位不完整。",
    "en": "PNG dimension fields are incomplete."
  },
  {
    "id": "m0493",
    "zh": "PNG 尺寸無效。",
    "en": "Invalid PNG dimensions."
  },
  {
    "id": "m0494",
    "zh": "擷取已超時，請重試。過期任務不會取代新預覽。",
    "en": "Capture timed out. Please retry. Expired tasks will not replace a newer preview."
  },
  {
    "id": "m0495",
    "zh": "FPS 轉數快",
    "en": "FPS"
  },
  {
    "id": "m0496",
    "zh": "銀行轉帳",
    "en": "Bank transfer"
  },
  {
    "id": "m0497",
    "zh": "未設定",
    "en": "Not configured"
  },
  {
    "id": "m0498",
    "zh": "未完成",
    "en": "Incomplete"
  },
  {
    "id": "m0499",
    "zh": "已設定",
    "en": "Configured"
  },
  {
    "id": "m0500",
    "zh": "收款資料格式不支援，未變更資料。",
    "en": "Unsupported payment detail format. No data was changed."
  },
  {
    "id": "m0501",
    "zh": "請縮短收款資料並移除換行或控制字元。",
    "en": "Shorten payment details and remove line breaks or control characters."
  },
  {
    "id": "m0502",
    "zh": "收款圖片記錄不完整。",
    "en": "The payment image record is incomplete."
  },
  {
    "id": "m0503",
    "zh": "銀行轉帳使用文字資料，不接受收款圖片。",
    "en": "Bank transfers use text details and do not accept payment images."
  },
  {
    "id": "m0504",
    "zh": "請重新匯入可讀取的官方圖片，或明確移除此圖片。",
    "en": "Import a readable official image again, or explicitly remove it."
  },
  {
    "id": "m0505",
    "zh": "FPS ID 應為 7 或 9 位數字。",
    "en": "An FPS ID must contain 7 or 9 digits."
  },
  {
    "id": "m0506",
    "zh": "請檢查電郵格式。",
    "en": "Check the email format."
  },
  {
    "id": "m0507",
    "zh": "請檢查電話格式，並核對是否已關聯 FPS。",
    "en": "Check the phone format and that it is linked to FPS."
  },
  {
    "id": "m0508",
    "zh": "請填寫一種 FPS 標識或匯入官方收款碼。",
    "en": "Enter an FPS identifier or import an official payment code."
  },
  {
    "id": "m0509",
    "zh": "請匯入 PayMe 官方收款碼。",
    "en": "Import an official PayMe payment code."
  },
  {
    "id": "m0510",
    "zh": "請補齊銀行名稱、收款人姓名及帳號。",
    "en": "Complete the bank name, account holder and account number."
  },
  {
    "id": "m0511",
    "zh": "請核對資料後勾選商家確認。",
    "en": "Check the details, then select merchant confirmation."
  },
  {
    "id": "m0512",
    "zh": "尚未填寫銀行資料",
    "en": "Bank details not entered"
  },
  {
    "id": "m0513",
    "zh": "商家上載的官方收款碼",
    "en": "Official payment code uploaded by merchant"
  },
  {
    "id": "m0514",
    "zh": "尚未上載官方收款碼",
    "en": "Official payment code not uploaded"
  },
  {
    "id": "m0515",
    "zh": "尚未填寫收款資料",
    "en": "Payment details not entered"
  },
  {
    "id": "m0516",
    "zh": "包郵",
    "en": "Shipping included"
  },
  {
    "id": "m0517",
    "zh": "順豐運費到付",
    "en": "SF Express freight collect"
  },
  {
    "id": "m0518",
    "zh": "面交",
    "en": "In-person handover"
  },
  {
    "id": "m0519",
    "zh": "自訂配送",
    "en": "Custom delivery"
  },
  {
    "id": "m0520",
    "zh": "草稿",
    "en": "Draft"
  },
  {
    "id": "m0521",
    "zh": "已建立",
    "en": "Created"
  },
  {
    "id": "m0522",
    "zh": "已取消",
    "en": "Cancelled"
  },
  {
    "id": "m0523",
    "zh": "未付款",
    "en": "Unpaid"
  },
  {
    "id": "m0524",
    "zh": "已付款",
    "en": "Paid"
  },
  {
    "id": "m0525",
    "zh": "已退款",
    "en": "Refunded"
  },
  {
    "id": "m0526",
    "zh": "待履約",
    "en": "Pending fulfilment"
  },
  {
    "id": "m0527",
    "zh": "已發貨",
    "en": "Shipped"
  },
  {
    "id": "m0528",
    "zh": "已交付",
    "en": "Handed over"
  },
  {
    "id": "m0529",
    "zh": "重試",
    "en": "Retry"
  },
  {
    "id": "m0530",
    "zh": "正在讀取本機資料…",
    "en": "Loading local data…"
  },
  {
    "id": "m0531",
    "zh": "返回",
    "en": "Back"
  },
  {
    "id": "m0532",
    "zh": "訂單",
    "en": "Orders"
  },
  {
    "id": "m0533",
    "zh": "付款",
    "en": "Payment"
  },
  {
    "id": "m0534",
    "zh": "履約",
    "en": "Fulfilment"
  },
  {
    "id": "m0535",
    "zh": "全部文字、商品及素材尚未完成排版，請重試預覽。",
    "en": "Text, items and images have not finished laying out. Retry the preview."
  },
  {
    "id": "m0536",
    "zh": "原收款圖片未能載入，已停止生成。",
    "en": "The original payment image could not load. Generation stopped."
  },
  {
    "id": "m0537",
    "zh": "頁面不在前景，請重試預覽。",
    "en": "The screen is not in the foreground. Retry the preview."
  },
  {
    "id": "m0538",
    "zh": "捕獲容器尚未掛載。",
    "en": "The capture container is not mounted yet."
  },
  {
    "id": "m0539",
    "zh": "未能量度可見捕獲範圍，請重試。",
    "en": "The visible capture area could not be measured. Please retry."
  },
  {
    "id": "m0540",
    "zh": "通知捕獲區域未完整顯示，請返回前景後重試；不會假定隱藏視圖可正常擷取。",
    "en": "The notice capture area is not fully visible. Return to the foreground and retry. Hidden views are not assumed safe to capture."
  },
  {
    "id": "m0541",
    "zh": "第 %{v0} 項商品",
    "en": "Item %{v0}"
  },
  {
    "id": "m0542",
    "zh": "付款說明及頁尾",
    "en": "Payment instructions and footer"
  },
  {
    "id": "m0543",
    "zh": "產生期間頁面或佈局改變，已丟棄結果。",
    "en": "The screen or layout changed during generation. The result was discarded."
  },
  {
    "id": "m0544",
    "zh": "PNG 尺寸不符：%{v0} × %{v1} px，預期 1080 × %{v2} px。未裁切內容，請回報此尺寸。",
    "en": "PNG dimensions do not match: %{v0} × %{v1} px, expected 1080 × %{v2} px. Content was not cropped. Report these dimensions."
  },
  {
    "id": "m0545",
    "zh": "正在準備圖片預覽，請保持此頁開啟。",
    "en": "Preparing image preview. Keep this screen open."
  },
  {
    "id": "m0546",
    "zh": "此模板未能繪製，請重試預覽。",
    "en": "This template could not render. Retry the preview."
  },
  {
    "id": "m0547",
    "zh": "正在核對圖片及目前訂單…",
    "en": "Checking image and current order…"
  },
  {
    "id": "m0548",
    "zh": "僅供歷史查看 · %{v0}",
    "en": "Historical viewing only · %{v0}"
  },
  {
    "id": "m0549",
    "zh": "分享圖片",
    "en": "Share image"
  },
  {
    "id": "m0550",
    "zh": "已儲存至相簿",
    "en": "Saved to Photos"
  },
  {
    "id": "m0551",
    "zh": "儲存至相簿",
    "en": "Save to Photos"
  },
  {
    "id": "m0552",
    "zh": "開啟系統設定",
    "en": "Open system settings"
  },
  {
    "id": "m0553",
    "zh": "未能開啟設定，請手動前往 iPhone 設定 → OrderMori → 相片。",
    "en": "Could not open settings. Go to iPhone Settings → OrderMori → Photos manually."
  },
  {
    "id": "m0554",
    "zh": "移除此 PNG？",
    "en": "Remove this PNG?"
  },
  {
    "id": "m0555",
    "zh": "只刪除此份本機輸出，不會刪除訂單、收款設定或官方原圖。外部副本不受影響。",
    "en": "Only this local output will be deleted. The order, payment settings and official original images remain. External copies are unaffected."
  },
  {
    "id": "m0556",
    "zh": "保留",
    "en": "Keep"
  },
  {
    "id": "m0557",
    "zh": "移除",
    "en": "Remove"
  },
  {
    "id": "m0558",
    "zh": "列表",
    "en": "List"
  },
  {
    "id": "m0559",
    "zh": "本機付款通知",
    "en": "Local payment notices"
  },
  {
    "id": "m0560",
    "zh": "歷史圖片保留產生當時的內容，不代表目前仍需付款，也不代表已到帳。",
    "en": "Historical images keep their original contents. They do not mean payment is still due or has been received."
  },
  {
    "id": "m0561",
    "zh": "PNG 未能顯示，檔案可能已失效。請返回列表移除，訂單與原圖不受影響。",
    "en": "PNG could not be displayed; the file may be invalid. Return to the list to remove it. The order and original image are unaffected."
  },
  {
    "id": "m0562",
    "zh": "移除此 PNG",
    "en": "Remove this PNG"
  },
  {
    "id": "m0563",
    "zh": "尚未儲存付款通知 PNG。",
    "en": "No payment notice PNGs saved yet."
  },
  {
    "id": "m0564",
    "zh": "查看 PNG",
    "en": "View PNG"
  },
  {
    "id": "m0565",
    "zh": "待填單價",
    "en": "Enter price"
  },
  {
    "id": "m0566",
    "zh": "待完善金額",
    "en": "Check amount"
  },
  {
    "id": "m0567",
    "zh": "正在讀取草稿…",
    "en": "Loading draft…"
  },
  {
    "id": "m0568",
    "zh": "草稿已儲存在此 iPhone",
    "en": "Draft saved on this iPhone"
  },
  {
    "id": "m0569",
    "zh": "草稿已關閉",
    "en": "Draft closed"
  },
  {
    "id": "m0570",
    "zh": "草稿未能儲存。",
    "en": "Could not save draft. "
  },
  {
    "id": "m0571",
    "zh": "此訂單金額及對外資料已鎖定，請返回詳情。",
    "en": "This order’s amounts and customer-facing details are locked. Return to its details."
  },
  {
    "id": "m0572",
    "zh": "正在自動儲存…",
    "en": "Saving draft…"
  },
  {
    "id": "m0573",
    "zh": "捨棄這份草稿？",
    "en": "Discard this draft?"
  },
  {
    "id": "m0574",
    "zh": "尚未建立正式訂單，不會消耗或退還任何額度。",
    "en": "No saved order has been created. No allowance will be used or returned."
  },
  {
    "id": "m0575",
    "zh": "保留草稿",
    "en": "Keep draft"
  },
  {
    "id": "m0576",
    "zh": "捨棄草稿",
    "en": "Discard draft"
  },
  {
    "id": "m0577",
    "zh": "編輯中",
    "en": "Editing"
  },
  {
    "id": "m0578",
    "zh": "未暫存",
    "en": "Not saved"
  },
  {
    "id": "m0579",
    "zh": "已暫存",
    "en": "Saved"
  },
  {
    "id": "m0580",
    "zh": "暫存中",
    "en": "Saving"
  },
  {
    "id": "m0581",
    "zh": "已關閉",
    "en": "Closed"
  },
  {
    "id": "m0582",
    "zh": "讀取中",
    "en": "Loading"
  },
  {
    "id": "m0583",
    "zh": "返回訂單",
    "en": "Back to orders"
  },
  {
    "id": "m0584",
    "zh": "清除商家運費？",
    "en": "Clear shop shipping charge?"
  },
  {
    "id": "m0585",
    "zh": "這個配送方式不向商家支付運費，原有運費會清零。",
    "en": "The shop does not collect shipping for this method. The existing shipping charge will be set to zero."
  },
  {
    "id": "m0586",
    "zh": "保留原設定",
    "en": "Keep current settings"
  },
  {
    "id": "m0587",
    "zh": "清零並切換",
    "en": "Clear & switch"
  },
  {
    "id": "m0588",
    "zh": "買家資料",
    "en": "Buyer details"
  },
  {
    "id": "m0589",
    "zh": "買家標識（必填）",
    "en": "Buyer identifier (required)"
  },
  {
    "id": "m0590",
    "zh": "IG 用戶名、稱呼或客戶代號",
    "en": "IG username, name or customer reference"
  },
  {
    "id": "m0591",
    "zh": "商品明細 · %{v0}",
    "en": "Items · %{v0}"
  },
  {
    "id": "m0592",
    "zh": "加入商品",
    "en": "Add item"
  },
  {
    "id": "m0593",
    "zh": "選擇常用商品",
    "en": "Choose saved products"
  },
  {
    "id": "m0594",
    "zh": "尚未加入商品，點按上方「加入商品」。",
    "en": "No items yet. Tap “Add item” above."
  },
  {
    "id": "m0595",
    "zh": "商品 %{v0} 名稱",
    "en": "Item %{v0} name"
  },
  {
    "id": "m0596",
    "zh": "輸入商品名稱",
    "en": "Enter product name"
  },
  {
    "id": "m0597",
    "zh": "移除商品 %{v0}",
    "en": "Remove item %{v0}"
  },
  {
    "id": "m0598",
    "zh": "商品 %{v0} 單價（HK$）",
    "en": "Item %{v0} unit price (HK$)"
  },
  {
    "id": "m0599",
    "zh": "單價",
    "en": "Price"
  },
  {
    "id": "m0600",
    "zh": "減少商品 %{v0} 數量",
    "en": "Decrease item %{v0} quantity"
  },
  {
    "id": "m0601",
    "zh": "商品 %{v0} 數量",
    "en": "Item %{v0} quantity"
  },
  {
    "id": "m0602",
    "zh": "增加商品 %{v0} 數量",
    "en": "Increase item %{v0} quantity"
  },
  {
    "id": "m0603",
    "zh": "行金額",
    "en": "Line total"
  },
  {
    "id": "m0604",
    "zh": "每張訂單最多 20 項商品。",
    "en": "Up to 20 items per order."
  },
  {
    "id": "m0605",
    "zh": "配送方式",
    "en": "Delivery method"
  },
  {
    "id": "m0606",
    "zh": "買家另付運費",
    "en": "Buyer pays shipping separately"
  },
  {
    "id": "m0607",
    "zh": "設定商家運費",
    "en": "Set shop shipping charge"
  },
  {
    "id": "m0608",
    "zh": "商家運費 HK$0",
    "en": "Shop shipping HK$0"
  },
  {
    "id": "m0609",
    "zh": "運費由買家另付順豐；商品貨款仍需先付。",
    "en": "The buyer pays SF Express shipping separately. Payment for the items is still due first."
  },
  {
    "id": "m0610",
    "zh": "商家收取運費（HK$）",
    "en": "Shipping charged by shop (HK$)"
  },
  {
    "id": "m0611",
    "zh": "整單固定折扣（選填）",
    "en": "Fixed order discount (optional)"
  },
  {
    "id": "m0612",
    "zh": "整單固定折扣（HK$，選填）",
    "en": "Fixed order discount (HK$, optional)"
  },
  {
    "id": "m0613",
    "zh": "訂單備註（選填）",
    "en": "Order note (optional)"
  },
  {
    "id": "m0614",
    "zh": "例如：顏色、尺寸或交付安排",
    "en": "For example: colour, size or delivery arrangements"
  },
  {
    "id": "m0615",
    "zh": "%{v0}本頁不代表已收款。",
    "en": "%{v0}This screen does not confirm payment received."
  },
  {
    "id": "m0616",
    "zh": "儲存成功才計入 Free 額度。",
    "en": "Only successful order creation counts towards Free allowance. "
  },
  {
    "id": "m0617",
    "zh": "儲存修改不會建立新單或再扣額度。",
    "en": "Saving edits does not create another order or use allowance. "
  },
  {
    "id": "m0618",
    "zh": "應付總額",
    "en": "Total due"
  },
  {
    "id": "m0619",
    "zh": "待填寫有效金額",
    "en": "Enter valid amounts"
  },
  {
    "id": "m0620",
    "zh": "完成輸入",
    "en": "Done typing"
  },
  {
    "id": "m0621",
    "zh": "儲存訂單",
    "en": "Save order"
  },
  {
    "id": "m0622",
    "zh": "儲存修改",
    "en": "Save changes"
  },
  {
    "id": "m0623",
    "zh": "收款資料快照",
    "en": "Payment details snapshot"
  },
  {
    "id": "m0624",
    "zh": "本次收款方式",
    "en": "Payment method for this order"
  },
  {
    "id": "m0625",
    "zh": "未指定收款方式",
    "en": "No payment method selected"
  },
  {
    "id": "m0626",
    "zh": "保留儲存當時的資料；店舖設定不會回寫此訂單。",
    "en": "Keeps details as saved. Shop settings do not update this order."
  },
  {
    "id": "m0627",
    "zh": "選擇本次單一收款方式",
    "en": "Choose one payment method for this order"
  },
  {
    "id": "m0628",
    "zh": "暫不指定",
    "en": "Not selected yet"
  },
  {
    "id": "m0629",
    "zh": "%{v0} · 保留已選資料",
    "en": "%{v0} · Selected details kept"
  },
  {
    "id": "m0630",
    "zh": "正在檢查",
    "en": "Checking"
  },
  {
    "id": "m0631",
    "zh": "仍可儲存真實訂單，之後按權限補選。",
    "en": "You can still save the order and explicitly select a method later if permitted."
  },
  {
    "id": "m0632",
    "zh": "找不到當時圖片，不會自動換成店舖最新圖片。",
    "en": "The original image was not found. The shop’s latest image will not be substituted."
  },
  {
    "id": "m0633",
    "zh": "收款資料未完成或圖片缺失，不影響普通訂單儲存；不代表可正式發出付款通知。",
    "en": "Incomplete payment details or a missing image do not block normal order saving. They do not qualify for an official payment notice."
  },
  {
    "id": "m0634",
    "zh": "選擇收款方式",
    "en": "Choose payment method"
  },
  {
    "id": "m0635",
    "zh": "本單最多選擇一種方式。選擇會保存當時的資料，不會自動追隨店舖更新。",
    "en": "One method per order. Selection saves a snapshot, which does not automatically follow shop updates."
  },
  {
    "id": "m0636",
    "zh": " · 店舖預設",
    "en": " · Shop default"
  },
  {
    "id": "m0637",
    "zh": " · 點選將明確套用最新資料",
    "en": " · Tap to explicitly use current details"
  },
  {
    "id": "m0638",
    "zh": "尚未儲存收款設定。你可以先建立訂單，或到店舖補齊資料。",
    "en": "No payment settings saved yet. You can create an order first or complete details in My Shop."
  },
  {
    "id": "m0639",
    "zh": "管理店舖收款資料",
    "en": "Manage shop payment details"
  },
  {
    "id": "m0640",
    "zh": "查看已選官方圖片",
    "en": "View selected official image"
  },
  {
    "id": "m0641",
    "zh": "放大檢視上載的官方收款圖片",
    "en": "Enlarge uploaded official payment image"
  },
  {
    "id": "m0642",
    "zh": "點按放大 · 保留原圖比例",
    "en": "Tap to enlarge · Original proportions"
  },
  {
    "id": "m0643",
    "zh": "找不到原收款圖片，請重新匯入。",
    "en": "Original payment image not found. Import it again."
  },
  {
    "id": "m0644",
    "zh": "圖片未能完整讀取，請重新匯入。",
    "en": "The image could not be read completely. Import it again."
  },
  {
    "id": "m0645",
    "zh": "官方收款圖片",
    "en": "Official payment image"
  },
  {
    "id": "m0646",
    "zh": "關閉官方收款圖片預覽",
    "en": "Close official payment image preview"
  },
  {
    "id": "m0647",
    "zh": "請核對收款對象與留白。本 App 不驗證付款碼或實際到帳。",
    "en": "Check the recipient and clear margins. This app does not verify payment codes or receipt of funds."
  },
  {
    "id": "m0648",
    "zh": "已有同名商品",
    "en": "Product name already exists"
  },
  {
    "id": "m0649",
    "zh": "如要保留另一件同名商品，請明確確認。原商品不會被覆蓋。",
    "en": "Explicitly confirm if you want to keep another product with this name. The original will not be overwritten."
  },
  {
    "id": "m0650",
    "zh": "返回檢查",
    "en": "Back to review"
  },
  {
    "id": "m0651",
    "zh": "確認儲存此商品",
    "en": "Confirm save"
  },
  {
    "id": "m0652",
    "zh": "仍然新增",
    "en": "Add another anyway"
  },
  {
    "id": "m0653",
    "zh": "編輯常用商品",
    "en": "Edit saved product"
  },
  {
    "id": "m0654",
    "zh": "新增常用商品",
    "en": "New saved product"
  },
  {
    "id": "m0655",
    "zh": "關閉",
    "en": "Close"
  },
  {
    "id": "m0656",
    "zh": "儲存名稱與預設單價，下次開單直接選用。修改只影響之後的選取。",
    "en": "Save a name and default price for your next order. Changes affect future selections only."
  },
  {
    "id": "m0657",
    "zh": "商品名稱",
    "en": "Product name"
  },
  {
    "id": "m0658",
    "zh": "例如：手作髮圈",
    "en": "For example: handmade hair tie"
  },
  {
    "id": "m0659",
    "zh": "預設單價（HK$）",
    "en": "Default price (HK$)"
  },
  {
    "id": "m0660",
    "zh": "儲存商品",
    "en": "Save product"
  },
  {
    "id": "m0661",
    "zh": "加入常用商品",
    "en": "Add to library"
  },
  {
    "id": "m0662",
    "zh": "不會修改任何草稿、歷史訂單、收款快照或已保存的付款通知。",
    "en": "Drafts, historical orders, payment snapshots and saved notices will not change."
  },
  {
    "id": "m0663",
    "zh": "已加入「%{v0}」× 1，可繼續選取。",
    "en": "Added “%{v0}” × 1. You can keep selecting."
  },
  {
    "id": "m0664",
    "zh": "完成",
    "en": "Done"
  },
  {
    "id": "m0665",
    "zh": "搜尋常用商品名稱或規格",
    "en": "Search saved product names or variants"
  },
  {
    "id": "m0666",
    "zh": "搜尋商品名稱或規格",
    "en": "Search product name or variant"
  },
  {
    "id": "m0667",
    "zh": "每次加入一項，數量為 1；本單可獨立改名及改價。",
    "en": "Each selection adds one item with quantity 1. Edit its name and price independently in this order."
  },
  {
    "id": "m0668",
    "zh": "已達每張訂單 20 項上限，請先返回調整。",
    "en": "This order has reached the 20-item limit. Return to edit it first."
  },
  {
    "id": "m0669",
    "zh": "沒有相符商品",
    "en": "No matching products"
  },
  {
    "id": "m0670",
    "zh": "尚未建立常用商品",
    "en": "No saved products yet"
  },
  {
    "id": "m0671",
    "zh": "試試其他名稱。",
    "en": "Try another name."
  },
  {
    "id": "m0672",
    "zh": "仍可手動開單，也可到「我的店舖」新增商品。",
    "en": "You can still enter items manually, or add products in My Shop."
  },
  {
    "id": "m0673",
    "zh": "加入 %{v0}，%{v1}，數量 1",
    "en": "Add %{v0}, %{v1}, quantity 1"
  },
  {
    "id": "x0",
    "zh": "買家、訂單編號或運單號碼",
    "en": "Buyer, order or tracking no."
  },
  {
    "id": "x1",
    "zh": "全部",
    "en": "All"
  },
  {
    "id": "x2",
    "zh": "待發貨",
    "en": "To fulfil"
  },
  {
    "id": "x3",
    "zh": "已完成",
    "en": "Completed"
  },
  {
    "id": "x4",
    "zh": "準備好開第一張單了嗎？",
    "en": "Ready for your first order?"
  },
  {
    "id": "x5",
    "zh": "填寫買家和商品，儲存後便可在這裡跟進收款與發貨。",
    "en": "Add a buyer and items, then save to track payment and fulfilment here."
  },
  {
    "id": "x6",
    "zh": "語言 / Language",
    "en": "語言 / Language"
  },
  {
    "id": "x7",
    "zh": "跟隨系統",
    "en": "Follow system"
  },
  {
    "id": "x8",
    "zh": "繁體中文（香港）",
    "en": "繁體中文（香港）"
  },
  {
    "id": "x9",
    "zh": "即時切換介面語言。你輸入的資料及付款通知圖片不會改變。",
    "en": "Change the interface language immediately. Your input and payment notice images stay unchanged."
  },
  {
    "id": "x10",
    "zh": "未支援的系統語言使用繁體中文（香港）。",
    "en": "Unsupported system languages use Traditional Chinese (Hong Kong)."
  },
  {
    "id": "x11",
    "zh": "語言設定已儲存。",
    "en": "Language preference saved."
  },
  {
    "id": "x12",
    "zh": "語言設定未能儲存，原設定保持不變。請重試。",
    "en": "Could not save language preference. The previous setting is unchanged. Please retry."
  },
  {
    "id": "x13",
    "zh": "未能讀取語言設定，請重試；不會清除原設定。",
    "en": "Could not read language preference. Retry; existing settings will not be cleared."
  },
  {
    "id": "x14",
    "zh": "正在讀取語言設定…",
    "en": "Loading language preference…"
  },
  {
    "id": "x15",
    "zh": "目前介面語言",
    "en": "Current interface language"
  },
  {
    "id": "x16",
    "zh": "明確儲存建立訂單",
    "en": "Order explicitly saved and created"
  },
{
  "id": "b4_notice_language",
  "zh": "通知語言",
  "en": "Notice language"
},
{
  "id": "b4_notice_zh",
  "zh": "繁體中文",
  "en": "Traditional Chinese"
},
{
  "id": "b4_notice_language_accessibility",
  "zh": "通知語言：%{v0}",
  "en": "Notice language: %{v0}"
},
{
  "id": "b4_notice_backup_language",
  "zh": "備份付款通知語言無效。",
  "en": "Invalid payment notice language in backup."
},
{
  "id": "p4c_used",
  "zh": "本月已建立 %{v0} / %{v1} 張訂單",
  "en": "%{v0} of %{v1} orders used this month"
},
{
  "id": "p4c_allowance",
  "zh": "每月可免費建立 15 張正式訂單，取消、刪除及退款不退還當月額度。",
  "en": "Create up to 15 orders each month for free. Cancellations, deletions and refunds do not return used allowance."
},
{
  "id": "p4c_reset",
  "zh": "每月 1 日重新計算，未用額度不累積。草稿及歷史訂單仍可使用。",
  "en": "Allowance resets on the first day of each month in Hong Kong time. Unused allowance does not carry over. Drafts and existing orders remain available."
},
{
  "id": "p4c_empty",
  "zh": "本月免費額度已用完",
  "en": "Monthly free allowance used up"
},
{
  "id": "p4c_draft",
  "zh": "編輯草稿",
  "en": "Edit draft"
},
{
  "id": "p4c_clock_title",
  "zh": "請檢查裝置時間",
  "en": "Check device time"
},
{
  "id": "p4c_limit",
  "zh": "本月 15 張免費訂單已用完。下月將重新獲得 15 張額度；歷史訂單及草稿仍可使用。Pro 購買將於後續版本提供。",
  "en": "All 15 free orders for this month have been used. You will get 15 more next month. Existing orders and drafts remain available. Pro purchases will be available in a future version."
},
{
  "id": "p4c_clock",
  "zh": "裝置時間早於已記錄月份，請校正時間後建立訂單；歷史訂單及草稿仍可使用。",
  "en": "Device time is earlier than a previously recorded month. Correct the clock before creating an order. Existing orders and drafts remain available."
},
{
  "id": "p4c_clock_invalid",
  "zh": "裝置時間無效，請校正時間後重試。",
  "en": "Device time is invalid. Correct the clock and try again."
},
{
  "id": "p4c_data",
  "zh": "月度額度記錄無效，未重設任何用量。",
  "en": "Monthly allowance records are invalid. No usage has been reset."
},
{
  "id": "p4c_restore",
  "zh": "還原完成。店舖、訂單及圖片已重新載入；已記錄的月度用量不會回退。",
  "en": "Restore complete. Your shop, orders and images have been reloaded. Recorded monthly usage has not been reduced."
},
{
  "id": "p4c_restore_confirm",
  "zh": "還原將取代此裝置現有的店舖及訂單資料，建議先建立備份。常用商品庫亦會取代；舊備份沒有商品時還原為空庫。不合併訂單、不恢復 Pro，保留本機與備份已知的月度建立記錄，用量不回退。",
  "en": "Restoring replaces this device’s shop, orders and product catalog. Back up first. Older backups without products restore an empty catalog. Orders are not merged and Pro is not restored. Known monthly creation records are retained from both sources so usage cannot decrease."
},
{
  "id": "p4c_restore_detail",
  "zh": "常用商品庫會一併取代；舊備份沒有商品時還原為空庫。保留各月已知建立記錄及最高月份，不因還原重發額度。備份不授予 Pro；卸載或完全抹除後無法保證保留用量。",
  "en": "The catalog is replaced too; old backups without products restore an empty catalog. Known monthly creation records and the latest recorded month are retained. Restoring does not grant new allowance or Pro. Usage may not survive uninstalling or fully erasing the device."
},
{
  "id": "backup_financial_rules",
  "zh": "本機會保留已知的付款及退款證據。若備份的訂單紀錄與這些證據衝突，整份備份將無法還原。",
  "en": "This device retains known payment and refund evidence. If the backup’s order records conflict with this evidence, the entire restore is blocked."
},
{
  "id": "backup_financial_conflict",
  "zh": "此備份與裝置上已記錄的訂單付款或退款資料存在衝突。為保障交易紀錄，未有還原任何資料。請選擇較新的完整備份。",
  "en": "This backup conflicts with payment or refund records already recorded on this device. To protect your transaction history, no data has been restored. Please select a more recent complete backup."
},
{
  "id": "backup_financial_invalid",
  "zh": "備份的永久財務證據無效，未還原。",
  "en": "The backup contains invalid permanent payment evidence. No data has been restored."
},
{
  "id": "backup_financial_incomplete",
  "zh": "備份的永久財務證據不完整。",
  "en": "The backup’s permanent payment evidence is incomplete."
},
{
  "id": "backup_financial_schema_mismatch",
  "zh": "備份的永久財務證據與本機資料庫版本不符。",
  "en": "The backup’s permanent payment evidence is incompatible with this device’s database."
},
{
  "id": "backup_financial_async",
  "zh": "永久財務證據必須完成非同步一致性檢查。",
  "en": "Permanent payment evidence requires an asynchronous consistency check."
},
{
  "id": "p4c_summary_period",
  "zh": "已記錄額度月份",
  "en": "Recorded allowance month"
},
{
  "id": "p4c_summary_used",
  "zh": "該月已建立訂單",
  "en": "Orders used that month"
},
{
  "id": "p4c_backup_invalid",
  "zh": "備份月度額度記錄無效。",
  "en": "Invalid monthly allowance records in backup."
},
{
  "id": "p4c_backup_events",
  "zh": "備份月度建立記錄無法校驗。",
  "en": "Monthly creation records in the backup could not be verified."
},
{
  "id": "p4c_backup_conflict",
  "zh": "本機與備份月度建立記錄衝突，未取代資料。",
  "en": "Local and backup monthly creation records conflict. No data was replaced."
},
{
  "id": "p4c_summary_invalid",
  "zh": "備份月度額度摘要與資料庫不符。",
  "en": "The backup monthly allowance summary does not match its database."
},
{
  "id": "p4c_old_draft",
  "zh": "這份草稿已曾建立正式訂單；還原不會重發建立次數，請另開新草稿。",
  "en": "This draft was already used to create an order. Restoring does not grant another creation. Start a new draft."
},
{
  "id": "p4d_000",
  "zh": "了解 OrderMori Pro",
  "en": "Explore OrderMori Pro"
},
{
  "id": "p4d_001",
  "zh": "已解鎖 · 無限訂單",
  "en": "Unlocked · Unlimited orders"
},
{
  "id": "p4d_002",
  "zh": "Pro · 無限訂單",
  "en": "Pro · Unlimited orders"
},
{
  "id": "p4d_003",
  "zh": "一次購買，永久解鎖",
  "en": "One-time purchase, lifetime unlock"
},
{
  "id": "p4d_004",
  "zh": "無限建立正式訂單",
  "en": "Unlimited orders"
},
{
  "id": "p4d_005",
  "zh": "移除付款通知品牌署名",
  "en": "Remove OrderMori branding from payment notices"
},
{
  "id": "p4d_006",
  "zh": "無月費、無自動續訂",
  "en": "No subscription or recurring fees"
},
{
  "id": "p4d_007",
  "zh": "Pro 已永久解鎖",
  "en": "Pro unlocked for life"
},
{
  "id": "p4d_008",
  "zh": "升級 OrderMori Pro",
  "en": "Upgrade to OrderMori Pro"
},
{
  "id": "p4d_009",
  "zh": "為你的小店，留更多開單空間。",
  "en": "More room for your growing shop."
},
{
  "id": "p4d_010",
  "zh": "已擁有 OrderMori Pro",
  "en": "You own OrderMori Pro"
},
{
  "id": "p4d_011",
  "zh": "永久解鎖 · %{v0}",
  "en": "Unlock for life · %{v0}"
},
{
  "id": "p4d_012",
  "zh": "正在載入 Apple 價格…",
  "en": "Loading Apple price…"
},
{
  "id": "p4d_013",
  "zh": "Apple 商品暫不可用",
  "en": "Apple product unavailable"
},
{
  "id": "p4d_014",
  "zh": "重新載入 Apple 商品",
  "en": "Reload Apple product"
},
{
  "id": "p4d_015",
  "zh": "正在恢復購買…",
  "en": "Restoring purchases…"
},
{
  "id": "p4d_016",
  "zh": "恢復購買",
  "en": "Restore Purchases"
},
{
  "id": "p4d_017",
  "zh": "正在確認 Apple 權益…",
  "en": "Checking Apple entitlements…"
},
{
  "id": "p4d_018",
  "zh": "一次性購買 · 無訂閱月費 · 不設使用期限",
  "en": "One-time purchase · No subscription · No expiry"
},
{
  "id": "p4d_019",
  "zh": "價格由 Apple 按你的 App Store 地區提供，與訂單的 HKD 金額無關。",
  "en": "Apple provides pricing for your App Store region. This is separate from your HKD order amounts."
},
{
  "id": "p4d_020",
  "zh": "兩款模板、商品庫、分享、相簿儲存及備份仍免費。已保存圖片不會因升級而改寫。",
  "en": "Both templates, saved products, sharing, photo export and backups stay free. Upgrading never rewrites saved images."
},
{
  "id": "p4d_021",
  "zh": "除 Apple 確認退款或撤銷等特殊交易情況外，正常購買不因時間經過失效。換裝置可使用相同 Apple 購買帳戶恢復。",
  "en": "Your purchase does not expire with time, except for refunds or revocations confirmed by Apple. Restore it on another device using the same Apple purchase account."
},
{
  "id": "p4d_022",
  "zh": "移除 OrderMori 署名 · Pro",
  "en": "Remove OrderMori branding · Pro"
},
{
  "id": "p4d_023",
  "zh": "購買權益已改變，未建立或輸出過期內容，請重試。",
  "en": "Your purchase entitlement changed. No order or outdated output was saved. Please try again."
},
{
  "id": "p4d_024",
  "zh": "請先透過 Apple 解鎖 Pro，才可移除新圖片的品牌署名。",
  "en": "Unlock Pro through Apple before removing branding from new images."
},
{
  "id": "p4d_025",
  "zh": "備份通知署名設定無效。",
  "en": "The backup contains invalid notice branding settings."
},
{
  "id": "p4d_026",
  "zh": "備份通知署名資料無效。",
  "en": "The backup contains invalid notice branding metadata."
},
{
  "id": "p4d_027",
  "zh": "此 Development Build 尚未包含內購模組，請重新構建後再試。",
  "en": "This development build does not include the purchase module. Rebuild the app and try again."
},
{
  "id": "p4d_028",
  "zh": "暫時無法確認 Apple 購買資料。已確認的離線權益不會因網絡中斷而到期，請稍後重試。",
  "en": "Apple purchase information is temporarily unavailable. Verified offline entitlements do not expire because of a network interruption. Please try again later."
},
{
  "id": "p4d_029",
  "zh": "Apple 交易未能通過驗證，未授予新的 Pro 權益。請重試或恢復購買。",
  "en": "The Apple transaction could not be verified. No new Pro entitlement was granted. Retry or restore purchases."
},
{
  "id": "p4d_030",
  "zh": "Apple 商品目前無法載入，未顯示價格或發起購買。請檢查網絡及商店設定後重試。",
  "en": "The Apple product could not be loaded. No price is shown and no purchase was started. Check your connection and store settings, then retry."
},
{
  "id": "p4d_031",
  "zh": "已取消購買，未解鎖或變更訂單。",
  "en": "Purchase cancelled. No entitlement or order was changed."
},
{
  "id": "p4d_032",
  "zh": "購買正等待 Apple 或家長批准，確認有效交易前不會解鎖。",
  "en": "The purchase is awaiting Apple or parental approval. Pro will unlock only after a valid transaction is verified."
},
{
  "id": "p4d_033",
  "zh": "OrderMori Pro 已永久解鎖。",
  "en": "OrderMori Pro is unlocked for life."
},
{
  "id": "p4d_034",
  "zh": "已恢復 OrderMori Pro。",
  "en": "OrderMori Pro restored."
},
{
  "id": "p4d_035",
  "zh": "未找到可恢復的有效 Pro 購買，請確認目前的 Apple 購買帳戶。",
  "en": "No valid Pro purchase was found. Check your current Apple purchase account."
},
{
  "id": "p4d_036",
  "zh": "Apple 購買未能完成，請稍後重試。未授予新的權益。",
  "en": "The Apple purchase could not be completed. Try again later. No new entitlement was granted."
},
{
  "id": "p4d_037",
  "zh": "未能完成恢復購買。請檢查網絡及 Apple 帳戶後重試。",
  "en": "Purchases could not be restored. Check your connection and Apple account, then retry."
},
{
  "id": "p4d_038",
  "zh": "Apple 已確認 Pro 權益不再有效。資料仍保留，新圖片將使用 Free 品牌署名。",
  "en": "Apple confirmed that Pro is no longer valid. Your data is preserved. New images will use Free branding."
},
{
  "id": "p4d_039",
  "zh": "Pro 已驗證，交易完成處理仍待重試；請稍後重新同步。",
  "en": "Pro is verified. Transaction completion needs another attempt; please sync again later."
},
{
  "id": "p4d_040",
  "zh": "本月 15 張免費訂單已用完。下月將重新獲得 15 張額度；歷史訂單及草稿仍可使用。可了解 OrderMori Pro 永久解鎖。",
  "en": "All 15 free orders for this month have been used. You will receive 15 new slots next month. Your history and drafts remain available. Explore the lifetime OrderMori Pro unlock."
},
{ "id": "p4d_unbranded", "zh": "無 OrderMori 署名", "en": "Without OrderMori branding" },
{
  "id": "release_0",
  "zh": "私隱政策",
  "en": "Privacy Policy"
},
{
  "id": "release_1",
  "zh": "未能開啟私隱政策",
  "en": "Unable to open the privacy policy"
},
{
  "id": "release_2",
  "zh": "請檢查網絡後重試。",
  "en": "Check your connection and try again."
},
{
  "id": "release_3",
  "zh": "網址待提供",
  "en": "Link not yet available"
},
{
  "id": "release_4",
  "zh": "正在開啟…",
  "en": "Opening…"
},
{
  "id": "release_5",
  "zh": "了解資料儲存、使用及私隱選擇",
  "en": "Data storage, use and your privacy choices"
},
{
  "id": "release_support",
  "zh": "技術支援",
  "en": "Support"
},
{
  "id": "release_support_error",
  "zh": "未能開啟技術支援",
  "en": "Unable to open support"
},
{
  "id": "release_support_description",
  "zh": "使用說明、常見問題及聯絡開發者",
  "en": "Guides, FAQs and contact the developer"
}
] as const;
