# ExtraXiters — Discord Bot (OPTIONAL long-running worker)

> ⚠️ **This is the OPTIONAL long-running bot.**
>
> The website + API + daily auto-purge all live on Vercel (see `../extraxiters-vercel/`).
> This bot is ONLY needed if you want:
> - Slash commands in Discord: `/sync-all`, `/purge-expired`, `/check-user`
> - Auto-purge every 5 minutes (more responsive than Vercel's daily cron)
>
> **Vercel cannot host this bot** because Discord Gateway requires a persistent WebSocket connection,
> and Vercel functions die after a few seconds. You need a host that supports long-running Node.js.

## 🆓 خيارات الاستضافة المجانية (كلها بدون فيزا)

| الخيار | فيزا؟ | التعقيد | Uptime | مناسب لـ |
|-------|-------|---------|--------|----------|
| **Replit**        | ❌ لأ | ⭐ سهل | 24/7 (مع UptimeRobot) | المستخدم العادي |
| **PC محلي**       | ❌ لأ | ⭐⭐ متوسط | طول ما الـ PC شغّال | اللي عنده PC دايماً شغّال |
| **Android Termux** | ❌ لأ | ⭐⭐⭐ متقدم | طول ما الموبايل شحن | اللي معندوش PC |
| **Glitch**        | ❌ لأ | ⭐⭐ متوسط | 24/7 (مع pinger) | بديل Replit |

> 💡 **لو مش محتاج slash commands**: استخدم Vercel-only mode (مفيش بوت خالص).
> شوف `../extraxiters-vercel/DEPLOY_NO_VISA.md` للتفاصيل الكاملة.

---

## 🚀 خيارات النشر (اختر واحداً)

### 🥇 الخيار A: Vercel-only (بدون بوت خالص) — الأبسط
شوف `../extraxiters-vercel/DEPLOY_NO_VISA.md` → الخيار 1.
الموقع + API + purge يومي على Vercel. مفيش بوت.

---

## 🥇 الخيار B: Vercel + Replit (إذا Replit شغّال عندك)

### 🆓 ليه Replit؟ (Why Replit?)

| المنصة | فيزا مطلوبة؟ | مجاني؟ | يدعم WebSocket دائم؟ |
|---------|--------------|--------|----------------------|
| Vercel  | ❌ لأ         | ✅ نعم  | ❌ لأ (serverless)    |
| Render  | ✅ آه         | ✅ نعم  | ✅ نعم                |
| **Replit** | **❌ لأ**  | **✅ نعم** | **✅ نعم**         |
| Railway | ✅ آه         | ❌ لأ   | ✅ نعم                |
| Koyeb   | ✅ آه         | محدود  | ✅ نعم                |

Replit هو الحل الأمثل لو معندكش فيزا **و Replit شغّال عندك**.

> ❌ **لو Replit مش شغّال عندك**: روح على الخيار C أو D تحت.

---

### 🚀 خطوات النشر على Replit

### 1) اعمل Replit جديد

1. روح على [replit.com](https://replit.com) واعمل حساب (Google تسجيل سريع).
2. اضغط **Create Repl** → اختار Template: **Node.js**.
3. سمّيه `extraxiters-bot`.
4. ارفع محتويات مجلد `extraxiters-bot/` (الملفات اللي جنبك دلوقتي) للـ Repl:
   - اسحب ودوس الملفات في الـ Replit file tree، أو
   - استخدم GitHub: ارفع المجلد على GitHub repo، واعمل Repl من الـ repo.

### 2) ثبّت الـ dependencies

في Replit Shell (تحت الشاشة) اكتب:

```bash
npm install
```

### 3) ضبط الـ Secrets

في الـ Repl، على الشمال هتلاقي قفل 🔒 اسمه **Secrets**. اعمل الـ keys دي:

| Key | Value |
|-----|-------|
| `BOT_TOKEN` | توكن البوت من Discord Developer Portal |
| `CLIENT_ID` | `1534574426148831394` |
| `CLIENT_SECRET` | سرّ الـ OAuth2 من Discord Developer Portal |
| `GUILD_ID` | `1455671618989723766` |
| `REDIRECT_URI` | `https://YOUR-VERCEL-PROJECT.vercel.app/api/auth/discord/callback` (URL بتاع Vercel) |
| `WEBSITE_URL` | `https://YOUR-VERCEL-PROJECT.vercel.app` |
| `FIREBASE_DB_URL` | `https://extraxiters-42bcb-default-rtdb.asia-southeast1.firebasedatabase.app` |
| `FIREBASE_DB_SECRET` | Firebase Console → Project Settings → Database → Secret |
| `LOG_CHANNEL_ID` | (اختياري) ID الشات اللي عايز اللوجات تروحله |

### 4) شغّل البوت

دوس زرار **Run** الأخضر فوق. البوت هيبدأ، وهتلاقي في الكونسول:

```
[KEEPALIVE] Started - pinging https://extraxiters-bot.xxx.repl.co/health every 4 min
[BOT] Logged in as ExtraXiters#xxxx
[BOT] Slash commands registered
```

### 5) 🛡️ مهم جداً: اخلّي البوت شغّال 24/7 على Replit المجاني

Replit المجاني بيوقف الـ Repl بعد فترة من عدم النشاط. KeepAlive (اللي شغّال جوه البوت) بينفّس الموقع كل 4 دقايق عشان يمنع النوم، بس ده مش كفاية لو الـ Repl اتقفل.

**الحل الأفضل (مجاني 100%):** استخدم [UptimeRobot](https://uptimerobot.com) عشان يطبطب على الـ health endpoint كل 5 دقايق:

1. اعمل حساب مجاني على [UptimeRobot](https://uptimerobot.com).
2. Add New Monitor → نوع **HTTP(s)**.
3. URL: `https://YOUR-REPL-NAME.YOUR-USERNAME.repl.co/health`
4. Interval: 5 minutes.
5. Save.

ده هيخلّي البوت فايق 24/7 من غير ما يدفع ولا فيزا.

> 💡 لو عندك Replit Hacker plan مدفوع ($3/شهر)، تقدر تفعّل **Always On** من إعدادات الـ Repl، وده يغنيك عن UptimeRobot. لكن مجاني تماماً مع KeepAlive + UptimeRobot.

---

## 🥈 الخيار C: Vercel + PC محلي (Windows/Mac/Linux) — لو Replit مش شغّال

> 💡 **الخيار ده ممتاز لو عندك PC شغّال أغلب اليوم**. البوت بيستهلك resources قليلة جداً.

### الخطوات:

1. **ثبّت Node.js** من [nodejs.org](https://nodejs.org) (LTS).
2. **انقل مجلد `extraxiters-bot/`** لأي مكان على الـ PC.
3. في الـ Terminal (أو Command Prompt):
   ```bash
   cd extraxiters-bot
   npm install
   ```
4. **اعمل ملف `.env`** في نفس المجلد (انسخ `.env.example` لـ `.env`):
   ```env
   BOT_TOKEN=your_real_bot_token
   CLIENT_ID=1534574426148831394
   CLIENT_SECRET=your_real_client_secret
   GUILD_ID=1455671618989723766
   REDIRECT_URI=https://YOUR-VERCEL-PROJECT.vercel.app/api/auth/discord/callback
   WEBSITE_URL=https://YOUR-VERCEL-PROJECT.vercel.app
   FIREBASE_DB_URL=https://extraxiters-42bcb-default-rtdb.asia-southeast1.firebasedatabase.app
   FIREBASE_DB_SECRET=your_firebase_db_secret
   LOG_CHANNEL_ID=
   KEEPALIVE_ENABLED=false
   PORT=3000
   ```
   > ⚠️ خلي `KEEPALIVE_ENABLED=false` على الـ PC محلي.

5. **شغّل البوت**:
   ```bash
   node index.js
   ```

6. **(اختياري) خلّيه يشتغل في الـ Background** عبر [PM2](https://pm2.keymetrics.io):
   ```bash
   npm install -g pm2
   pm2 start index.js --name extraxiters-bot
   pm2 startup  # يبدأ مع تشغيل الـ PC تلقائياً
   pm2 save
   ```

---

## 🥉 الخيار D: Vercel + Android (Termux) — لو معندكش PC

### الخطوات:

1. **نزّل Termux من [F-Droid](https://f-droid.org/packages/com.termux/)** (مش Play Store، النسخة هناك قديمة).

2. في Termux:
   ```bash
   pkg update
   pkg install nodejs git
   ```

3. **ارفع ملفات البوت على GitHub repo**، ثم:
   ```bash
   git clone https://github.com/YOUR_USERNAME/extraxiters-bot.git
   cd extraxiters-bot
   npm install
   ```

4. **اعمل ملف `.env`** (نفس القيم زي الخيار C):
   ```bash
   cp .env.example .env
   nano .env   # املأ القيم
   ```

5. **شغّل البوت**:
   ```bash
   node index.js
   ```

6. **مهم جداً: امنع Android من قتل Termux**:
   - Settings → Apps → Termux → Battery → **Unrestricted**
   - في Termux: `termux-wake-lock`

---

## 🛡️ الخيار E: Vercel + Glitch.com (بديل Replit)

1. ادخل [glitch.com](https://glitch.com) واعمل حساب (Google login).
2. **New Project → `glitch-hello-node`**.
3. استبدل محتويات `package.json`, `index.js`، واعمل ملف `keepalive.js` جديد بمحتوى البوت.
4. في tab `.env` على Glitch، ضيف نفس القيم زي الخيار C + السطر ده:
   ```env
   PUBLIC_URL=https://YOUR-PROJECT-NAME.glitch.me
   ```
5. استخدم [UptimeRobot](https://uptimerobot.com) لـ ping `https://YOUR-PROJECT-NAME.glitch.me/health` كل 5 دقايق.

---

## Structure

```
extraxiters-bot/
├── index.js         # Main bot entry (Discord gateway + HTTP server)
├── keepalive.js     # Self-ping (Replit/Render/Railway/Koyeb auto-detected)
├── .replit          # Replit config (run command, modules)
├── replit.nix       # Replit Nix environment (Node 20)
├── package.json
├── render.yaml      # Kept for users who still prefer Render (optional)
├── .env.example     # All env vars (placeholders only, NO real secrets)
└── .gitignore
```

---

## Required Env Vars

See [`.env.example`](./.env.example) for the full list. The most important:

- `BOT_TOKEN` — Discord bot token
- `CLIENT_ID`, `CLIENT_SECRET` — Discord OAuth2 credentials
- `GUILD_ID` — Discord server ID
- `REDIRECT_URI` — must point to **Vercel**, not Replit: `https://YOUR-VERCEL-PROJECT.vercel.app/api/auth/discord/callback`
- `WEBSITE_URL` — must point to **Vercel**: `https://YOUR-VERCEL-PROJECT.vercel.app`
- `FIREBASE_DB_SECRET` — Firebase Database Secret

---

## Slash Commands

Once running, the bot registers these guild slash commands:

| Command | Description |
|---------|-------------|
| `/sync-all` | Re-assign all active Discord roles from Firebase |
| `/purge-expired` | Manually purge all expired Discord roles |
| `/check-user <discord_id>` | Show all role records for a Discord user |

Only members with `Manage Roles` permission can use these commands.

---

## ⚠️ Security Note

If the original `RENDER_DEPLOY.md` from a previous upload contained **real secrets**
(BOT_TOKEN, CLIENT_SECRET, etc.), you MUST rotate them immediately in the Discord Developer Portal:

1. Bot → Reset Token
2. OAuth2 → Reset Secret

The `.env.example` here contains only placeholders.

---

## استكشاف الأخطاء (Troubleshooting)

| المشكلة | الحل |
|---------|------|
| البوت مش بيبدأ، فيه `Missing required environment variables` | في Replit Secrets، تأكد إنك ضفت كل الـ keys المطلوبة فوق |
| `[KEEPALIVE] No public URL detected` | طبيعي على local، على Replit هيتكشف تلقائياً من `REPL_SLUG` + `REPL_OWNER` |
| البوت بينام بعد فترة | استخدم UptimeRobot زي ما اتشرح فوق |
| Discord OAuth بيرجّع redirect_uri_mismatch | اتأكد إن `REDIRECT_URI` في Replit Secrets مطابق للي في Discord Developer Portal → OAuth2 → Redirects |
| Slash commands مش ظاهرة | البوت لازم يكون شغّال أول مرة عشان يسجّل الـ commands. استنى دقيقة وجرب تاني |
