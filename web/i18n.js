// SPDX-License-Identifier: AGPL-3.0-or-later
// UI translations. English source strings are the keys; a missing translation
// falls back to English. Check coverage with: node scripts/check-i18n.js
"use strict";
const LANGS = { en: "English", "zh-TW": "繁體中文（台灣）" };
const I18N = {
  // Traditional Chinese as used in Taiwan (台灣用語).
  "zh-TW": {
    // navigation and screens
    "Dashboard": "總覽", "Transactions": "交易", "Accounts": "帳戶", "Budgets": "預算",
    "Templates": "範本", "Cash flow": "收支", "Tags": "標籤", "Settings": "設定", "Main": "主選單", "Menu": "選單", "More": "更多", "Recent": "最近", "Day": "日", "Year": "年", "This week": "本週", "This month": "本月", "This year": "今年", "Received": "已收入", "Since {date}": "自 {date} 起", "Edit": "編輯", "Edit budget": "編輯預算",  "Add budget": "新增預算", "New budget": "新增預算", "Budget added.": "已新增預算。", "Income target": "收入目標", "Income targets": "收入目標", "Add income target": "新增收入目標", "New income target": "新增收入目標", "Edit income target": "編輯收入目標", "Income target added.": "已新增收入目標。", "Income target, {cycle} {limit}": "收入目標：{cycle} {limit}", "Target": "目標", "To go": "還差", "Reached": "達成率", "of target {limit}": "／目標 {limit}", "{amount} above target": "超出目標 {amount}", "{amount} to go": "還差 {amount}", "Target reached": "已達成目標", "On a date…": "指定日期…", "Last day": "最後一天", "{from}–{to} of {n} in all history": "全部紀錄 {n} 筆中的第 {from}–{to} 筆", "{n} per page": "每頁 {n} 筆", "Per page": "每頁筆數", "Pages": "分頁", "No transactions match your search.": "沒有符合搜尋的交易。", "Fills in": "填入", "Shortcuts": "捷徑", "+ New shortcut": "+ 新增捷徑", "No shortcuts yet. In the add form, choose ⋯ and Save as template.": "還沒有捷徑。在新增交易的表單點 ⋯，再選「存成範本」。", "More actions": "更多動作", "Save as template": "存成範本", "Type": "類型", "Filters": "篩選", "Filters · {n}": "篩選 · {n}",
    // enum labels
    "Expense": "支出", "Income": "收入", "Transfer": "轉帳",
    // hide amounts
    "Hide amounts": "隱藏金額", "Show amounts": "顯示金額", "Hidden amount": "已隱藏的金額",
    "Bank": "銀行", "Savings": "儲蓄", "Cash": "現金", "Investment": "投資", "Loan": "貸款",
    "Category": "分類",
    "Every {n} days": "每 {n} 天", "Every {n} weeks": "每 {n} 週", "Every {n} months": "每 {n} 個月", "Every {n} years": "每 {n} 年",
    "days": "天", "weeks": "週", "months": "個月", "years": "年", "Date range": "指定期間", "Custom…": "自訂…",
    "{amount} left": "剩 {amount}", "{amount} over": "超支 {amount}", "Starts {date}": "{date} 開始", "Ended {date}": "{date} 已結束",
    "{n} day(s) left": "還有 {n} 天", "of {limit}": "／{limit}",
    "Categories": "分類",
    "API keys": "API 金鑰", "Read your books": "讀取你的帳本", "Add and edit transactions": "新增與編輯交易", "Add and edit accounts": "新增與編輯帳戶",
    "Add and edit templates, generate due ones": "新增與編輯範本、產生到期交易",
    "Change settings": "變更設定", "Read": "讀取", "Never": "永不", "30 days": "30 天", "90 days": "90 天", "1 year": "1 年",
    "Copy this key now. It will not be shown again.": "請立即複製這把金鑰，之後不會再顯示。",
    "Created {date}": "{date} 建立", "Never used": "從未使用", "Expired {date}": "{date} 已過期", "Expires {date}": "{date} 到期",
    "Revoke": "撤銷", "Create a key": "建立金鑰", "Name, e.g. Budget agent": "名稱，例如：預算助理", "Key name": "金鑰名稱",
    "Permissions": "權限", "Expires": "到期", "Create key": "建立金鑰",
    "Revoke this key? Anything using it stops working at once.": "要撤銷這把金鑰嗎？使用它的程式會立刻停止運作。",
    "Key revoked.": "已撤銷金鑰。", "Choose at least one permission.": "至少選擇一項權限。",
    "Photo": "照片", "Change photo": "更換照片", "Upload photo": "上傳照片", "Remove photo": "移除照片", "Colour": "顏色",
    "Users": "使用者", "Administration": "網站管理", "Back to my books": "返回我的帳本", "Server": "伺服器", "Administrators": "管理員", "Sessions": "登入工作階段",
    "Version": "版本", "Running since": "啟動時間", "Runtime": "執行環境", "Database": "資料庫", "Database size": "資料庫大小", "Schema version": "結構版本", "Photo saved.": "已儲存照片。", "Crop photo": "裁切照片", "Zoom": "縮放", "Save photo": "儲存照片", "That photo is too small.": "這張照片太小了。",
    "Drag to move the photo; use the arrow keys to move and + or - to zoom": "拖曳以移動照片；也可用方向鍵移動，按 + 或 - 縮放", "That file is not an image this browser can read.": "這個瀏覽器無法讀取這個圖片檔。",
    "Two-step": "兩步驟", "You": "你", "Remove admin": "取消管理員", "Make admin": "設為管理員", "Reset password": "重設密碼",
    "Set password": "設定密碼", "Add a user": "新增使用者", "Add user": "新增使用者",
    "Password set. {name} was signed out everywhere.": "已設定密碼，{name}已在所有裝置登出。",
    "Delete {name} and all of their books? This cannot be undone.": "要刪除{name}及其所有帳本嗎？此動作無法復原。",
    "User deleted.": "已刪除使用者。", "User added.": "已新增使用者。",
    "or": "或", "Sign in with a passkey": "使用通行金鑰登入", "Passkey on {device}": "{device} 上的通行金鑰", "Passkey": "通行金鑰",
    "Added {date}": "{date} 加入", "Last used {date}": "{date} 最後使用", "Add a passkey": "新增通行金鑰", "Passkey name": "通行金鑰名稱",
    "This browser does not support passkeys.": "這個瀏覽器不支援通行金鑰。",
    "Remove this passkey? You will no longer be able to sign in with it.": "要移除這把通行金鑰嗎？之後就不能再用它登入。",
    "Passkey removed.": "已移除通行金鑰。", "Passkey added.": "已新增通行金鑰。", "Passkeys": "通行金鑰",
    "Two-step verification": "兩步驟驗證", "Code from your authenticator app": "驗證器 App 上的驗證碼",
    "Confirm it's you": "確認是你", "For your security, enter your password again.": "為了帳號安全，請再輸入一次密碼。", "Continue": "繼續",
    "Wrong password.": "密碼錯誤。", "Too many tries. Try again in a few minutes.": "嘗試次數過多，請過幾分鐘再試。",
    "Wrong username or password.": "使用者名稱或密碼錯誤。", "That username is taken.": "這個使用者名稱已有人使用。", "The current password is wrong.": "目前的密碼錯誤。", "Sign-in expired. Enter your password again.": "登入已逾時，請重新輸入密碼。",
    "This sign-in expired. Try again.": "這次登入已逾時，請再試一次。", "Wrong code.": "驗證碼錯誤。",
    "This passkey is not registered on this server.": "這把通行金鑰沒有在這台伺服器上註冊。",
    "This server is already set up. Sign in instead.": "這台伺服器已經設定完成，請直接登入。",
    "A username is {min}–{max} letters, digits, “.”, “_” or “-”, starting with a letter or digit.": "使用者名稱須為 {min}–{max} 個英文字母、數字、「.」、「_」或「-」，並以字母或數字開頭。",
    "A password is {min}–{max} characters.": "密碼須為 {min}–{max} 個字元。", "A display name is at most {n} characters.": "顯示名稱最多 {n} 個字元。",
    "Could not reach the server. Check the connection and try again.": "無法連線到伺服器，請檢查網路連線後再試一次。",
    "Lost your phone? Enter one of your recovery codes instead.": "手機遺失了？改輸入一組備用碼。", "Verify": "驗證", "‹ Back": "‹ 返回",
    "QR code for your authenticator app": "給驗證器 App 掃描的 QR 碼",
    "Scan the QR code with an authenticator app (Google Authenticator, 1Password, Authy…).": "用驗證器 App（Google Authenticator、1Password、Authy…）掃描 QR 碼。",
    "Or enter this key by hand:": "或手動輸入這組金鑰：", "Show key": "顯示金鑰", "Hide key": "隱藏金鑰", "Copy key": "複製金鑰", "Key copied.": "已複製金鑰。", "Enter the 6-digit code it shows:": "輸入 App 顯示的 6 位數驗證碼：",
    "Two-step verification is on.": "已開啟兩步驟驗證。",
    "Save these recovery codes somewhere safe. Each works once if you lose your phone; they will not be shown again.": "請把這些備用碼存放在安全的地方。手機遺失時，每組可使用一次；之後不會再顯示。",
    "Copy": "複製", "Download": "下載", "Done": "完成", "Copied.": "已複製。", "Copy failed.": "無法複製。", "nightly": "nightly", "Version details": "版本資訊", "Build time": "建置時間", "Server version": "伺服器版本", "App": "App", "Check for updates": "檢查更新", "Version {version} is available": "有新版本 {version}", "You have {version}.": "目前是 {version}。", "Downloading…": "下載中…", "The app restarts when it is done.": "完成後 App 會重新啟動。", "Follow Android's prompt to finish installing.": "請依照 Android 的提示完成安裝。", "Allow KiSiauThong to install apps on the screen Android opened, then come back and tap Update.": "請在 Android 開啟的畫面中允許 KiSiauThong 安裝應用程式，然後回到這裡點「更新」。", "Could not reach GitHub. Check that this device is online.": "連不到 GitHub，請確認這台裝置已連上網路。", "The download could not be verified, so it was not installed.": "無法驗證下載的檔案，因此沒有安裝。", "The download failed. ({detail})": "下載失敗。（{detail}）", "Android could not open its installer. ({detail})": "Android 無法開啟安裝程式。（{detail}）", "This update is no longer available. Check for updates in Settings → About.": "這個更新已無法使用，請到「設定 → 關於」檢查更新。", "Could not install the update. ({detail})": "無法安裝更新。（{detail}）", "Update": "更新", "Commit": "提交", "Nightly test build, built automatically every day": "每日自動建置的測試版（nightly）", "Copy failed; select the codes instead.": "無法複製，請直接選取備用碼。",
    "Authenticator app": "驗證器 App", "Off": "關閉", "On": "開啟", "Turn on": "開啟", "Turn off": "關閉",
    "{n} recovery code(s) left": "剩 {n} 組備用碼", "Current code": "目前的驗證碼", "Two-step verification is off.": "已關閉兩步驟驗證。",
    "Please sign in again.": "請重新登入。", "Create your account": "建立你的帳號", "Sign in": "登入",
    "You are the first user and will manage this server.": "你是第一位使用者，將負責管理這台伺服器。", "Username": "使用者名稱",
    "Display name": "顯示名稱", "Password": "密碼", "Create account": "建立帳號", "{name}: account menu": "{name}：帳號選單",
    "My account": "我的帳號", "Sign out": "登出", "Profile": "個人資料", "Administrator": "管理員", "Current password": "目前密碼",
    "New password": "新密碼", "Confirm new password": "確認新密碼", "Change password": "變更密碼", "Profile saved.": "已儲存個人資料。",
    "The new passwords do not match.": "兩次輸入的新密碼不一致。", "Password changed. Other devices were signed out.": "密碼已變更，其他裝置已登出。",
    "Language & region": "語言與地區", "Money": "金額", "Display": "顯示", "Export all data": "匯出所有資料",
    "Number format": "數字格式", "Groups of three (1,074,958)": "三位一組（1,074,958）", "Groups of four (107\u00A04958)": "四位一組（107\u00A04958）",
    "Plain (1074958)": "不分位（1074958）", "Number format saved.": "已儲存數字格式。",
    "Time": "時間", "Time zone": "時區", "Fill in current date and time": "填入現在的日期與時間", "Auto (this device · {zone})": "自動（這台裝置 · {zone}）", "Time zone saved.": "已儲存時區。",
    "{time} in {zone}": "{zone}當地 {time}", "Frequently used": "常用",
    "Owed": "欠款", "Card": "卡片", "Wallet": "錢包", "Phone": "手機", "Coins": "零錢", "Home": "住家", "Car": "汽車", "Travel": "旅行",
    "Gift": "禮物", "Work": "工作", "Shop": "商店", "Globe": "地球", "Icon": "圖示", "Optional": "選填",
    "{name} is at {pct}% of its limit": "{name}已用到上限的 {pct}%",
    "Free {amount}": "可用 {amount}", "Last activity {date}": "最近交易 {date}",
    "No transactions yet": "還沒有交易", 
    
    "Edit category": "編輯分類", "New category": "新增分類",
    "Every": "每", "First period starts": "第一期開始日", "From": "從", "To": "到",
    "Add category": "新增分類", "Category added.": "已新增分類。",
    "{spent} of {limit} spent · {period}": "已花 {spent}／{limit} · {period}",
    "Daily": "每日", "Weekly": "每週", "Monthly": "每月", "Quarterly": "每季", "Yearly": "每年",
    // common columns and fields
    "Account": "帳戶", "Amount": "金額", "Date": "日期", "Note": "備註", "Status": "狀態",     "Name": "名稱", "Currency": "幣別", "Balance": "餘額", "Free": "可用",
    "Budget": "預算", "Spent": "已花費", "Progress": "進度", "Remaining": "剩餘", "Share": "佔比",
    "Template": "範本", "Generates": "產生", "Schedule": "排程", "Next due": "下次到期", "To account": "轉入帳戶", "Title": "標題", "Template name": "範本名稱", "Rows": "列數", "Show": "顯示",
    // dashboard
    "Balances by currency": "各幣別餘額", "Expected to confirm": "待確認",
    "Spending this month": "本月支出", "Recent transactions": "最近交易", "Customize dashboard": "自訂總覽",
    "Widgets": "小工具", "Add": "加入", "Remove": "移除", "Servers": "伺服器", "In use": "使用中", "Switch": "切換", "Add server": "新增伺服器", "Add widget": "加入小工具", "Ended ({n})": "已結束 ({n})", "Account digits, what it is for, reminders…": "帳號末幾碼、用途、提醒…", "What it is, account details, reminders…": "這是什麼、帳號資料、提醒…", "What this category includes or leaves out…": "這個分類包含什麼、不包含什麼…", "Add {widget}": "加入「{widget}」", "Rows: {n}": "{n} 列", "Add a widget below.": "在下方加入小工具。", "Change server": "更換伺服器", "Change server (now {host})": "更換伺服器（目前：{host}）", "Switch to {name}": "切換到「{name}」", "Edit {name}": "編輯「{name}」", "Remove {name}": "移除「{name}」", "Remove {name} from this app? Its books stay on the server.": "要從這個 App 移除「{name}」嗎？帳本仍留在伺服器上。", "Width": "寬度", "‹ All widgets": "‹ 所有小工具",
    "Move {widget} earlier": "將{widget}往前移", "Move {widget} later": "將{widget}往後移",
    "Settings for {widget}": "{widget}設定", "Remove {widget}": "移除{widget}", "Remove from dashboard": "從總覽移除", "Duplicate": "複製", "Columns": "欄位", "Used": "已用", "Limit": "上限", "% of spending": "占支出比例", "Income this month": "本月收入", "Income sources this month": "本月收入來源", "% of income": "占收入比例", "Income source": "來源", "Rows by": "列出依據", "By source": "依來源", "Total": "合計", "No posted income this month.": "本月還沒有已入帳的收入。",
    "Details ›": "詳細 ›",
    "Move {column} left": "將{column}往左移", "Move {column} right": "將{column}往右移", "Keep at least one column.": "至少保留一個欄位。",
    "No widgets yet. Customize the dashboard to add some.": "還沒有小工具。自訂總覽來加入。", "Drop here to remove": "拖到這裡移除",
    "Drag widgets here, or use Add.": "把小工具拖到這裡，或按「加入」。",
    "Keep at least one item, or remove the widget.": "至少保留一項，或移除這個小工具。",
    "Reset to default": "還原預設", "Cancel": "取消", "Save": "儲存",
    "Full width": "全寬", "Half width": "半寬",
    "{n} account(s)": "{n} 個帳戶",
    "No budgets yet.": "還沒有預算。",
    // tag picker (issue #127)
    "Recently used": "最近用過", "Search tags": "搜尋標籤", "Search or choose tags": "搜尋或選擇標籤",
    ", budget": "，預算",
    "Create tag “{name}”": "新增標籤「{name}」", "No tags match “{q}”.": "沒有符合「{q}」的標籤。", "Tag “{name}” added.": "已新增標籤「{name}」。",
    "Uncategorised": "未分類", "No posted expenses this month.": "本月還沒有已入帳的支出。",
    "Dashboard saved.": "總覽已儲存。",
    "{spent} of {limit}": "{spent}／{limit}", "by {date}": "{date} 前",
    "No allocations yet": "還沒有分配",
    // transactions
    "All accounts": "所有帳戶", "All types": "所有類型", "All categories": "所有分類", "Checking…": "確認中…", "No categories yet.": "還沒有分類。",
    "Clear": "清除", "Today": "今天", "Spending faster than the period": "花得比時間進度快", "Expected range {min} – {max}.": "預計範圍 {min} – {max}。",
    "Expected on {date}, not confirmed yet. Check the amount and save to confirm it.": "預計在 {date}，尚未確認。核對金額後儲存即可確認。",
    "Has a note": "有備註",
    "Details worth remembering: who, why, receipt number…": "值得記下的細節：和誰、為什麼、收據號碼…", "Enter an amount other than zero.": "金額不能是 0。", "Enter the amount as a number.": "請用數字輸入金額。", "The amount is too large.": "金額太大。",
    "{box} holds {amount} in {account}; you can take out at most that.": "{box}在{account}只有 {amount}，最多只能取出這個金額。",
    "External": "外部", "External accounts": "外部帳戶", "New external account": "新增外部帳戶", "External account": "外部帳戶", "Paid": "已支付",
    "Paid to": "付給", "Received from": "收自", "Employer": "雇主", "Notifications": "通知", "Notifications ({n})": "通知（{n}）", "Dismiss": "清除", "Dismiss all": "全部清除",
    "You're all caught up.": "沒有新通知。", "Open in Transactions": "到交易頁查看", "Waiting for confirmation · {date} · {amount}": "等待確認 · {date} · {amount}",
    "{name} is over budget": "{name}超出預算",
    "{name} has used {pct}% of its budget": "{name}已用掉預算的 {pct}%", 
    "{name} reached its target": "{name}已達成目標", "{saved} of {target} saved": "已存 {saved}／{target}",
    "{name} passed its target date": "{name}已過目標日期", "{saved} of {target} saved; target date was {date}": "已存 {saved}／{target}，目標日期是 {date}", "Week": "週", "Month": "月", "Custom": "自訂", "Period": "期間", "Back to today": "回到今天", "End date": "結束日期",
    "No transactions in this period.": "這段期間沒有交易。", "A range can be at most {n} days.": "日期範圍最多 {n} 天。", "Tags": "標籤", "{n} transaction(s)": "{n} 筆交易", "Days open by default": "預設展開天數", "Days open by default saved.": "預設展開天數已儲存。", "Yesterday": "昨天", "No transactions yet.": "還沒有交易。", "Search note, tag, account…": "搜尋備註、標籤、帳戶…", "‹ Previous": "‹ 上一頁", "Next ›": "下一頁 ›",
    "Delete this transaction? This cannot be undone.": "要刪除這筆交易嗎？刪除後無法復原。", "Deleted.": "已刪除。",
    "Add transaction": "新增交易", "Edit transaction": "編輯交易", "Save transaction": "儲存交易", "Transaction editor": "交易編輯器",
    "Transaction updated.": "交易已更新。", "Saved.": "已儲存。", "Groceries": "買菜", "Close": "關閉",
    "From account": "轉出帳戶", "Choose an account to transfer to.": "請選擇轉入帳戶。",
    "Own accounts": "自己的帳戶", "Count transfers between own accounts": "計入自己帳戶之間的轉帳",
    "Amount by month": "各月金額", "From {month}": "{month}起", "From month": "起始月份", "Remove {month}": "移除{month}", "Choose a month and an amount.": "請選擇月份並輸入金額。",
    "{n} amount change(s)": "金額調整 {n} 次", "Latest: from {month}, {amount} (before: {prev})": "最近：{month}起 {amount}（之前 {prev}）", "Manage": "管理",
    "{name}: amount by month": "{name}的各月金額", "Amount from {month}": "{month}起的金額", "Current": "目前",
    "No other {currency} account. To move money into another currency, record spending in one account and income in the other.": "沒有其他 {currency} 帳戶。要換成其他幣別，請在一個帳戶記一筆支出，再在另一個帳戶記一筆收入。", "Target amount": "目標金額",
   
    // accounts
    "New account": "新增帳戶", "Edit account": "編輯帳戶",
    "Add account": "新增帳戶", "Save changes": "儲存變更", "Account added.": "帳戶已新增。", "Account updated.": "帳戶已更新。",
    "Opening balance": "期初餘額", "Savings A": "儲蓄帳戶 A",
    "Available balance {available} / limit {limit}": "可用餘額 {available}／額度 {limit}",
    // tags
    "Tag updated.": "標籤已更新。", "Target date": "目標日期", "House fund": "購屋基金", "Food": "餐飲",
   
    // money boxes
    // templates
    "Transaction templates": "交易範本", "Generate due": "產生到期項目", "+ New template": "＋ 新增範本", "No templates yet.": "還沒有範本。",
    "Enabled": "啟用中", "Paused": "已暫停", "Pause": "暫停", "Resume": "繼續",
    "Template added.": "範本已新增。", "Template updated.": "範本已更新。", "Add template": "新增範本",
    "New transaction template": "新增交易範本", "Edit transaction template": "編輯交易範本", "Streaming": "影音串流", "Frequency": "頻率", "Day of month": "每月日期", "Start date": "開始日期",
    "Expected min (variable bill, optional)": "預計最低（金額不固定的帳單，選填）", "Expected max (variable bill, optional)": "預計最高（金額不固定的帳單，選填）",
    "variable {min}–{max}": "不固定 {min}–{max}", "day {n}": "{n} 日", "from {date}": "自 {date} 起", "from {start} to {end}": "自 {start} 至 {end}",
    "Generated {n} due transaction(s).": "已產生 {n} 筆到期交易。",
    // confirm
    "Confirm expected transaction": "確認預計交易", "Delete": "刪除",
    // settings
    "Language": "語言", "Browser default": "依瀏覽器設定", "Language saved.": "語言已儲存。",
    "Appearance": "外觀", "Theme": "主題", "Mode": "模式", "High contrast": "高對比", "Warm": "暖色系", "Cool": "冷色系",
    "Follow system": "跟隨系統", "Light": "淺色", "Dark": "深色", "Theme saved.": "已儲存主題。", "Mode saved.": "已儲存模式。",
    "Your system asks for more contrast, so High contrast is in use.": "系統要求較高的對比，所以目前使用高對比。",
    // themes: custom themes, the editor and sync (issue #85, ADR 0027)
    "Amounts": "金額", "Spending": "支出", "Page": "頁面",
    "Net": "淨額", "Loading…": "載入中…", "By month": "每月", "Income and spending": "收入與支出", "No income or spending in {year}.": "{year}沒有收入或支出。", "Could not load the cash flow: {message}": "無法載入收支：{message}",
    "Background": "背景", "Cards": "卡片", "Text": "文字",
    "Secondary text": "次要文字", "Borders": "邊框", "Accent": "強調色",
    "Sidebar": "側欄", "Sidebar text": "側欄文字", "Good": "良好",
    "Warning": "警示", "Over budget": "超支", "Contrast with cards: {ratio}:1": "與卡片的對比：{ratio}:1",
    "Contrast with text: {ratio}:1": "與文字的對比：{ratio}:1", "Contrast with the sidebar: {ratio}:1": "與側欄的對比：{ratio}:1", "Contrast with sidebar text: {ratio}:1": "與側欄文字的對比：{ratio}:1",
    "“{name}” was not on the server yet, so it was uploaded for your other devices.": "伺服器上還沒有「{name}」，已經上傳，讓你的其他裝置也能使用。", "Themes are kept on this device only.": "主題只存在這台裝置。", "Syncing…": "同步中…",
    "Sync failed at {time}: {message}. The themes are still on this device.": "{time} 同步失敗：{message}。主題仍保存在這台裝置。", "Retry": "重試", "Synced at {time}": "{time} 已同步",
    "Not synced yet.": "尚未同步。", "Sync themes across devices": "跨裝置主題同步", "Sync theme selection": "主題選擇同步",
    "Custom themes are no longer synced. The copies on the server stay.": "已停止同步自訂主題。伺服器上的副本會保留。", "The selected theme is no longer synced.": "已停止同步目前選擇的主題。",
    "Duplicate as a custom theme": "複製為自訂主題", "{n} custom themes is the most a device keeps.": "每台裝置最多保留 {n} 個自訂主題。",
    "{name} (copy)": "{name}（副本）", "Edit theme": "編輯主題",
    "Edit colours": "編輯顏色", "Colours": "顏色", "Theme JSON": "主題 JSON",
    "Copy from dark": "從深色複製", "Copy from light": "從淺色複製", "Copy from dark into the light colours": "從深色複製到淺色", "Copy from light into the dark colours": "從淺色複製到深色",
    "Replace the light colours with a copy of the dark ones?": "要以深色的顏色取代淺色的顏色嗎？", "Replace the dark colours with a copy of the light ones?": "要以淺色的顏色取代深色的顏色嗎？", "Replace": "取代",
    "Copied the dark colours into light.": "已將深色的顏色複製到淺色。", "Copied the light colours into dark.": "已將淺色的顏色複製到深色。",
    "Copy JSON": "複製 JSON", "Apply pasted JSON": "套用貼上的 JSON", "Delete theme": "刪除主題",
    "Save theme": "儲存主題", "Preview": "預覽", "Leave without saving the changes to this theme?": "要離開而不儲存這個主題的變更嗎？",
    "Leave": "離開", "Saturation and brightness": "飽和度與亮度", "Hue": "色相",
    "Hex": "色碼", "Salary": "薪水", "Lunch": "午餐",
    "That is not valid JSON.": "這不是有效的 JSON。", "That is not a theme: its format must be kisiauthong-theme.": "這不是主題：format 必須是 kisiauthong-theme。", "Only theme JSON version 1 can be read.": "只能讀取第 1 版的主題 JSON。",
    "basedOn must be default, contrast, warm or cool.": "basedOn 必須是 default、contrast、warm 或 cool。", "{key} is not a hex colour like #1a2b3c.": "{key} 不是像 #1a2b3c 這樣的十六進位色碼。", "Applied. Ignored what a theme does not have: {keys}": "已套用。已略過主題沒有的項目：{keys}",
    "Applied.": "已套用。", "Give the theme a name.": "請為主題取個名稱。", "Delete the theme “{name}”?": "要刪除主題「{name}」嗎？",
    "Theme deleted.": "已刪除主題。", "Sync": "同步",
    // Settings → Sync (issue #104)
    "Live updates": "即時更新", "Last updated": "最後更新", "Themes": "主題", "About “{name}”": "關於「{name}」",
    "On: changes made on your other devices show here as they happen.": "已開啟：你在其他裝置上的變更會立即顯示在這裡。",
    "Connecting to the server…": "正在連線到伺服器…",
    "Offline: this device has no network. Changes show here when it is back online.": "離線：這台裝置沒有網路。恢復連線後，變更就會顯示在這裡。",
    "Not available in this browser. The page catches up when you come back to it.": "這個瀏覽器不支援。回到這個頁面時會自動更新。",
    "Shares your custom themes with your other devices that have this on.": "和其他有開啟這個選項的裝置共用你的自訂主題。",
    "When a theme was changed on two devices, the last change is kept. Deleting a theme deletes it on all of them.": "同一個主題在兩台裝置上都改過時，保留最後的修改。刪除主題會在所有裝置上刪除。",
    "Turning it off keeps the copies on the server.": "關閉後，伺服器上的副本會保留。",
    "Uses the theme you pick on your other devices that have this on. Light or dark mode stays per device.": "你選擇的主題也會用在其他有開啟這個選項的裝置上。淺色或深色模式由每台裝置各自設定。",
    "A custom theme you pick is uploaded too, even with Sync themes across devices off.": "選擇的自訂主題也會一起上傳，即使「跨裝置主題同步」是關閉的。",
    "Turning it off keeps what is on the server.": "關閉後，伺服器上的內容會保留。",
    "This browser keeps no settings, so the choice lasts until the page is closed.": "這個瀏覽器不保存設定，選擇只維持到關閉頁面為止。",
    "Page width": "頁面寬度", "Default": "預設", "Wide": "加寬", "Page width saved.": "頁面寬度已儲存。",
    "Spending and income": "收支顯示", "Signs and color": "符號和顏色", "Signs only (+ / −)": "只用 + / − 符號", "Color only": "只用顏色", "Spending and income display saved.": "收支顯示已儲存。",
    "With Color only, spending and income differ only by color and by the icon in front of each row.": "只用顏色時，收入和支出只靠顏色和每列前面的圖示分辨。",
    "Default currency": "預設幣別", "Default currency saved.": "預設幣別已儲存。", "Frequently used currencies": "常用幣別",
    "Add currency": "新增幣別", "+ Add currency…": "＋ 新增幣別…", "Remove {currency}": "移除 {currency}", "All currencies": "所有幣別",
    "{currency} added.": "已新增 {currency}。", "{currency} removed.": "已移除 {currency}。",
    "Data": "資料", "Export JSON": "匯出 JSON", "About": "關於", "License": "授權條款", "Source": "原始碼",
    "Set KISIAUTHONG_SOURCE_URL": "請設定 KISIAUTHONG_SOURCE_URL",
    // errors
    "Error: {message}": "錯誤：{message}", "Failed to load: {message}": "載入失敗：{message}",
    "Settings unavailable, using defaults: {message}": "無法讀取設定，改用預設值：{message}",
    // scheduled transactions (ADR 0014)
    "Scheduled": "已排程", "Posts {date}": "{date} 入帳",
    "{n} scheduled": "{n} 筆已排程", "Open an account for details": "點帳戶看明細", "Reserved and scheduled more than its balance": "已預留與排程超過餘額",
    "Scheduled {amount}": "已排程 {amount}", "Scheduled transaction": "排程交易", "Posts when saved": "儲存後立即入帳",
    "Dated today or earlier: saving posts it now.": "日期是今天或更早：儲存後會立即入帳。", "Scheduled · posts {date}": "已排程 · {date} 自動入帳",
    "Until then it is not in the balance of {account}, and not free to use.": "在那之前不計入「{account}」的餘額，也不算可用。",
    "Until then it is not in the balance; {amount} is held in {account} so it cannot be reserved or spent. Moving the date to today or earlier posts it.": "在那之前不計入餘額；{amount} 先從「{account}」保留，不能再分配或花用。把日期改成今天或更早會立即入帳。",
    "Until then it is not in the balance; the amount is held in {account} so it cannot be reserved or spent. Moving the date to today or earlier posts it.": "在那之前不計入餘額；金額先從「{account}」保留，不能再分配或花用。把日期改成今天或更早會立即入帳。",
    "Scheduled for {date}.": "已排程在 {date}。", "Posted.": "已入帳。", "Post now": "立即入帳",
    "Reserve": "預留款", "Reserves": "預留款", "Put in reserve": "存入預留款", "Reserved": "已預留", "No reserves yet.": "還沒有預留款。", "Reserved more than its balance": "預留超過餘額", "Reserved {amount}": "已預留 {amount}", "New reserve": "新增預留款", "Put in": "存入", "Take out": "取出", "Taken out": "已取出", "Allocations": "分配", "{n} allocation(s)": "{n} 筆分配", "No allocations in this period.": "這段期間沒有分配。", "Edit reserve": "編輯預留款", "Add reserve": "新增預留款", "Reserve updated.": "預留款已更新。", "Reserve added.": "已新增預留款。", "Delete {name}? Its {n} allocation(s) and {m} template(s) are deleted too. Your accounts and transactions stay as they are.": "要刪除「{name}」嗎？它的 {n} 筆分配和 {m} 個範本也會一併刪除。帳戶和交易不受影響。", "{account} · {amount} free": "{account} · 可用 {amount}", "{account} · holds {amount}": "{account} · 預留 {amount}", "Edit allocation": "編輯分配", "Put in {name}": "存入「{name}」", "Take out of {name}": "從「{name}」取出", "Fill remaining": "填入剩餘金額", "Fill remaining: {amount}": "填入剩餘金額：{amount}", "Delete this allocation? To undo a decision, add a new one instead.": "要刪除這筆分配嗎？若要撤回決定，請改為新增一筆分配。", "Allocation updated.": "分配已更新。", "Add, edit and merge categories and budgets": "新增、編輯與合併分類和預算", "Add and edit reserves and their allocations": "新增與編輯預留款和分配",
    // merging tags (#13, ADR 0017)
    "{n} tags": "{n} 個標籤", "Manage tags": "管理標籤", "Choose the tags to merge": "選擇要合併的標籤", "Sorted by name; counts are all transactions.": "依名稱排序；筆數為全部交易。",
    "{n} selected": "已選 {n} 個", "Pick 2 or more": "至少選 2 個", "Merge {n} tags": "合併 {n} 個標籤", "Merge options": "合併選項", "{cycle} {limit}": "{cycle} {limit}",
    "Keep which tag (the others merge into it)": "保留哪一個（其他的併入它）", "Name after merging": "合併後的名稱", "After merging": "合併後",
    "Budget (only one can stay)": "預算（只能保留一個）", "Choose…": "請選擇…", "Keep the budget of “{name}”: {budget}": "沿用「{name}」：{budget}", "No budget (a plain category)": "不設預算（變成一般分類）",
    "{n} of these tags have a budget. The one you keep counts the spending of all of them; the others are removed.": "這些標籤中有 {n} 個設了預算。保留的那個會計算合併後全部的支出，其他預算會刪除。",
    "The budget of “{name}” stays and now counts the merged transactions too.": "「{name}」的預算保留，並開始計算合併進來的交易。",
    "The budget of “{name}” moves to the merged tag and counts all of its transactions.": "「{name}」的預算會移到合併後的標籤，計算全部交易。",
    "What changes": "會有這些變動", "{n} transaction(s) move to “{name}”": "{n} 筆交易改成「{name}」",
    "{n} of them had two or more of these tags; each keeps one “{name}”, no duplicate.": "其中 {n} 筆原本同時有兩個以上這些標籤，合併後只留一個「{name}」，不會重複。",
    "{n} template(s) use “{name}” instead:": "{n} 個範本改用「{name}」：", "{n} dashboard widget(s) show “{name}” instead.": "{n} 個總覽小工具改為顯示「{name}」。",
    "Dismissed notices of the removed tags are cleared.": "被刪除標籤的已關閉通知一併清除。", "Removed:": "刪除：", "You can undo this right after merging.": "合併後可以立即復原。",
    "{n} transaction(s) in all": "共 {n} 筆交易", "Merge {n} tags into “{name}”": "合併 {n} 個標籤為「{name}」", "Merged {n} tags into “{name}”.": "已將 {n} 個標籤合併為「{name}」。",
    "Merge undone.": "已復原合併。", "Undo": "復原",
    // budget alert thresholds (#215, ADR 0033)
    "Budget alert thresholds": "預算比例提醒",
    "Set alert percentages per budget": "為各預算自訂比例提醒",
    "Budget alert thresholds saved.": "預算比例提醒設定已儲存。",
    "When on, each spending budget can alert at one or more percentages you choose (such as 80%, 100%, 110%). Default is 80% and 100%.": "開啟後，每個支出預算可設定一或多個提醒比例（例如 80%、100%、110%），預設為 80% 與 100%。",
    "When off, budgets alert at 80% and over budget as before. Any thresholds you saved are kept.": "關閉時，維持原本的 80% 與超支提醒，先前儲存的提醒比例會保留。",
    "Alert thresholds": "提醒比例",
    "Alert threshold (%)": "提醒比例（%）",
    "Remove threshold": "移除提醒比例",
    "+ Add": "+ 新增",
    "Alert thresholds must be whole numbers from 1 to {max}.": "提醒比例須為 1 到 {max} 的整數。",
    "Each alert threshold can only be listed once.": "提醒比例不能重複。",
    "Enter at least one alert threshold.": "請至少輸入一個提醒比例。",
    "At most {max} alert thresholds.": "最多可設定 {max} 個提醒比例。",
    "{name} reached {stage}% of its budget": "{name}已達預算的 {stage}%",
    "{spent} of {limit} spent ({pct}%) · {period}": "已花 {spent}／{limit}（{pct}%）· {period}",
  },
};
let LANG = "en";
// N_ marks a string for translation without translating it yet (translated where shown).
const N_ = (s) => s;
function __(s, vars) {
  let r = (LANG !== "en" && I18N[LANG] && I18N[LANG][s]) || s;
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return r;
}
// pickLang resolves the stored preference ("" = follow the browser).
function pickLang(pref) {
  if (pref && LANGS[pref]) return pref;
  for (const l of navigator.languages || [navigator.language || "en"]) {
    const x = String(l).toLowerCase();
    if (x === "zh-tw" || x.startsWith("zh-hant")) return "zh-TW";
    if (x.startsWith("en")) return "en";
  }
  return "en";
}
function setLang(lang) {
  LANG = LANGS[lang] ? lang : "en";
  document.documentElement.lang = LANG;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = __(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", __(el.dataset.i18nAria)));
  document.querySelectorAll("[data-i18n-title]").forEach((el) => el.setAttribute("title", __(el.dataset.i18nTitle)));
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => el.setAttribute("placeholder", __(el.dataset.i18nPlaceholder)));
}
