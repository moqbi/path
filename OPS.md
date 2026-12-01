# التشغيل على خادمٍ خاصّ — آثار مومنتس

البنية المقرَّرة: **خادم Hetzner واحد** يحمل التطبيق والقاعدة وRedis
وPgBouncer وCaddy، و**الملفّات تبقى في Cloudflare R2** (دلو `athar-media`،
إقليم WEUR) بلا تغيير.

هذا الملفّ خطواتُ التنفيذ. والقرارات التي يقوم عليها المنتج في
`CLAUDE.md`، وهجرةُ البيانات في `MIGRATION.md`.

---

## ١. الحال اليوم (نوفمبر ٢٠٢٦)

الكلُّ على خادمٍ واحد عند **Vultr** (المستخدم
`athar`، والمستودع في `/home/athar/app`). والنطاق `atharmts.com` خلف
Cloudflare.

| الطبقة | أين |
|---|---|
| الموقع العامّ (`athar-site`، ٣٠٠١) | الجذر: الهبوط، والقانونيّ، و`/u/*`، واللوحة `/admin` |
| تطبيق الويب (`athar-web`، ٣٠٠٠) | تحت `/app` |
| الواجهة البرمجيّة (`athar-api`، ٤٠٠٠) | `/v1/*` — يكلّمها الجوّال |
| القاعدة | Postgres 16 على الخادم نفسه، خلف PgBouncer |
| الملفّات | Cloudflare R2 `athar-media` (WEUR) |
| الشهادة | Cloudflare Origin CA في Caddy (بلا تجديد) — التفاصيل ٨٫٦ |
| الجوّال | آبل: منشورٌ في المتجر، الإصدار **٠٫١٫٥** على SDK 58 (`ascAppId` `6814671198`) — ما فيه في `CHANGELOG.md` |
| هواوي | AppGallery (App ID `119730833`): ٠٫١٫٥ **منشور** — ملفّ البناء `huawei`، ورابطُه يُكتب في اللوحة (`store.huawei`) فيظهر زرُّه في الموقع |
| الآيباد | مدموجٌ في `main` (القاعدة ٤٦٤) **بلا بناء** — يحتاج ٠٫١٫٦ ولقطاتِ آيباد ١٣ بوصة |
| الويب | سطحُ المكتب شريطٌ وهيكلٌ ولوحةُ لحظة، وعرضُ الجوال الزائدُ في وسط الشريط (القاعدة ٤٥٦) — يصل بـ`release.sh` وحده |

والمهامُّ المتكرّرة كلُّها — النشر، وبناءُ الجوّال ورفعُه، وتحديثاتُ OTA،
وتبديلُ المفاتيح — في **القسم ٨** آخرَ الملفّ.

---

## ٢. مقاس الخادم

خادمٌ واحد يكفي الإطلاق ويكفي عشرات الآلاف. والانقسام يأتي حين يصير
Postgres والتطبيق يتنازعان المعالج نفسه، لا قبل ذلك.

| المرحلة | العتاد | لماذا |
|---|---|---|
| الإطلاق (حتى ~٢٠ ألف مسجَّل) | ٨ vCPU / ١٦ GB / ١٦٠ GB NVMe | كلّ شيء على خادمٍ واحد بمريح |
| **القائم اليوم** (Vultr فرانكفورت) | ٤ GB / ١٠٠ GB | يكفي الإطلاق والتجربة، ويضيق عند بضعة آلافٍ نشطين: Postgres وخدمتا Node وRedis في أربعة غيغا. والرامُ أوّلُ ما ينفد، فراقب `free -m` |
| نموّ (~٨٠ ألفاً) | معالجٌ **مخصَّص** ٨ / ٣٢ GB / ٢٤٠ GB (صنف CCX) | Postgres يكره المعالج المشترَك: تأخّرُ الاستعلام يتذبذب بلا سبب ظاهر |
| ٢٠٠ ألف | خادما تطبيق (٨ / ١٦ لكلٍّ) + خادم قاعدة مخصَّص (١٦ / ٦٤ / ٥٠٠ GB) | عند هذا الحدّ يفصل كلٌّ منهما عن الآخر |

قواعد تسري على كلّ المراحل:

- **القرص NVMe محلّيّ لا وحدة تخزينٍ شبكيّة**: أقراص Hetzner المنفصلة
  (Volumes) تمرّ بالشبكة، وPostgres يقيس عمره بزمن `fsync`.
- **الرام قبل الأنوية للقاعدة**: الفهارس كلّها لازم تجلس في الذاكرة.
- **الموقع فرانكفورت أو نورنبرغ**: دلو R2 في أوروبا الغربية، فيبقى
  الملفّ قريباً من الخادم الذي يقدّمه.
- **ولا إقليمَ لـHetzner في المملكة**. والبيانات هنا مواقعُ وصورٌ
  وعلاقات، وهي بياناتٌ شخصيّة تحت نظام حماية البيانات السعوديّ
  (`CLAUDE.md` ← اعتبارات نظاميّة). فإن لزم أن تبقى داخل المملكة،
  فالخطّة نفسها تُنفَّذ عند مزوّدٍ له مركزٌ في الرياض أو جدّة أو
  الدمّام — وليست هذه الخطوات مرتبطةً بـHetzner في شيء.

**والنطاق هو البند الذي يفاجئ**: الملفّات تمرّ بالتطبيق لا برابطٍ مباشر
(القاعدة ١٠٣). فكلّ صورةٍ تُقرأ مرّتين: من R2 إلى الخادم، ومن الخادم إلى
الجهاز. باقات Hetzner تُدخل ٢٠ تيرابايت خروجاً شهريّاً للخادم، وتُحاسب
على ما زاد. ضع **Cloudflare أمام النطاق بالوكيل مفعَّلاً** من اليوم
الأوّل: خبيئتُه تبتلع صور العرض المتكرّرة، وهي أكثر ما يُقرأ.

---

## ٢ب. إغلاق Render

بعد النقل تصير القاعدةُ على الخادم هي الحيّة، وتبقى قاعدةُ Render نسخةً
جامدة — **إلّا أن يظلّ بابٌ يكتب فيها**. وأشهرُها ويبهوك RevenueCat:
عنوانٌ لم يُحدَّث يبعث كلَّ عمليّة شراءٍ إلى الخادم القديم، فيدفع
المستخدم ولا يُفعَّل اشتراكه ولا تصل نقاطه — ولا يظهر خطأٌ في أيّ شاشة.

فقبل أن يُغلَق شيء، يُقارَن الاثنان قراءةً فقط:

```bash
RENDER_DATABASE_URL="postgresql://…render.com/…?sslmode=require" \
DIRECT_URL="postgresql://athar:…@127.0.0.1:5432/athar" \
  scripts/ops/compare-render.sh
```

ثمّ بالترتيب:

1. في RevenueCat → Integrations → Webhook: العنوان
   `https://atharmts.com/v1/webhooks/revenuecat`.
2. أيّ عنوانٍ آخر سُجّل عند طرفٍ خارجيّ على `*.onrender.com` — عودةُ
   مزوّدٍ، أو تنبيهٌ، أو مهمّةٌ مجدولة — يُحوَّل إلى النطاق.
3. تُقارَن القاعدتان بالأمر أعلاه، ولا يُطفأ شيءٌ حتى يتّضح أنّ الخادم
   أحدث.
4. تُوقَف خدمتا Render ثمّ تُحذف القاعدة — **بعد نسخةٍ منها عندك**.

> **و`migrate-from-render.sh` ليس أداةَ هذه المرحلة**: `--clean` فيه
> تمحو ما على الخادم وتضع نسخة Render مكانه. صحيحٌ يوم النقل والقاعدة
> فارغة، وخسارةٌ بعده. ولذلك يقف اليوم إن وجد مستخدمين ولا يمضي إلّا
> بـ`OVERWRITE=yes`.

---

## ٣. التنصيب

**سكربتٌ واحد يفعل كلَّ ما في هذا القسم** — والخطواتُ بعده مشروحةٌ لمن
أراد أن يقرأ ما يجري أو يصلح خطوةً بعينها:

```bash
# على الخادم، بـroot، مرّةً واحدة
curl -fsSL https://raw.githubusercontent.com/moqbi/path/main/scripts/ops/bootstrap.sh -o bootstrap.sh
SSH_KEY="ssh-ed25519 AAAA… اسمك" bash bootstrap.sh
```

يفعل بالترتيب: مستخدمٌ بلا كلمة مرور، وقفلُ SSH على المفاتيح، وجدارُ
نار، وfail2ban، وتحديثاتٌ أمنيّة تلقائية، ثمّ Node 22 وPostgres 16
وPgBouncer وRedis وCaddy، ثمّ **ضبطُ Postgres على حجم رام الخادم
فعلياً** (يقرأ `/proc/meminfo` ولا يكتب رقماً)، ثمّ القاعدةُ ومستخدمُها
بكلمةٍ عشوائية يطبعها لك في النهاية.

ثمّ النقلُ والنشر:

```bash
# بـathar، من جذر المستودع
RENDER_DATABASE_URL="postgresql://…render.com/…?sslmode=require" DIRECT_URL="postgresql://athar:…@127.0.0.1:5432/athar" ADMIN_EMAILS="you@example.com"   scripts/ops/migrate-from-render.sh

# وهذه بـroot: ما يُكتب في /etc ليس لحساب التطبيق
cp /home/athar/app/scripts/ops/athar-*.service /home/athar/app/scripts/ops/athar-*.timer /etc/systemd/system/
cp /home/athar/app/scripts/ops/Caddyfile /etc/caddy/Caddyfile
# وكلّما تغيّر `scripts/ops/Caddyfile` (آخرُه تدقيقُ أكتوبر: الثقةُ بعنوان الزائر
# من Cloudflare وحدها) يُنسخ ثانيةً ثمّ: caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
systemctl daemon-reload && systemctl enable athar-web athar-site athar-api
systemctl enable --now athar-backup.timer

# والنشرُ بـathar
sudo -iu athar bash -lc "cd ~/app && scripts/ops/deploy.sh"
systemctl reload caddy
```

> **وحسابُ `athar` بلا كلمة مرور** عمداً (لا يُدخَل إليه إلا بمفتاح)،
> فـ`sudo` منه يسأل عن كلمةٍ لا وجود لها. ولهذا يُعطى في `bootstrap.sh`
> إذناً بلا كلمة لأمرين بعينهما — إعادةِ تشغيل الخدمتين وإعادةِ تحميل
> Caddy — وما عداهما يُفعل من جلسة root.

> **وثلاث خدماتٍ لا اثنتان** (القاعدة ١٢٢): `athar-site` على ٣٠٠١ يحمل
> صفحة الهبوط و`/contact` و`/delete-account` و`/u/*` واللوحة على الجذر،
> و`athar-web` على ٣٠٠٠ يحمل التطبيق تحت `/app`، و`athar-api` على ٤٠٠٠.
> و`basePath` يُدمج وقت البناء: تغييرُه يستلزم `deploy.sh` لا إعادةَ
> تشغيل.

> **وترتيبُ السحابة يهمّ**: يبقى سجلّا DNS **رماديَّين** (بلا وكيل) حتى
> يأخذ Caddy شهادته — التحدّي يمرّ بالمنفذ ٨٠ — ثمّ يُلوَّنان برتقاليّاً
> ووضعُ TLS على **Full (strict)**. وبالعكس تُقرأ الشهادةُ خطأً ٥٢٦.

### الخطوات مشروحةً

أوبونتو ٢٤٫٠٤ LTS. كلّ ما يلي بـ`root` ما لم يُذكر غيره.

### ٣٫١ الأساس

```bash
apt update && apt upgrade -y
apt install -y ufw fail2ban unattended-upgrades postgresql-16 \
               pgbouncer redis-server git curl ffmpeg
dpkg-reconfigure --priority=low unattended-upgrades

adduser --disabled-password --gecos "" athar

# جدار النار: الويب وSSH وحدهما. القاعدة لا تُفتح على العالم بحال.
ufw default deny incoming && ufw allow OpenSSH && ufw allow 80 && ufw allow 443
ufw enable
```

وفي لوحة Hetzner: فعّل جدارها أيضاً بنفس المنافذ — طبقتان أفضل من
واحدة، وخطأٌ في `ufw` لا يفتح الخادم كلّه.

و**الدخول بالمفاتيح وحدها**: في `/etc/ssh/sshd_config` اجعل
`PasswordAuthentication no` و`PermitRootLogin prohibit-password`.

> **وخادمٌ قائمٌ من قبل هذا السطر ينقصه ffmpeg**: ثُبِّت في
> `bootstrap.sh` متأخّراً، فمن أقلع خادمه قبله يضيفها بيده —
> `apt install -y ffmpeg` ثمّ `systemctl restart athar-api`. وعلامتُها
> في السجلّ سطرٌ يقول `[media] ffprobe مفقود`، وأثرُها على المستخدم
> رسالةٌ صوتيّة وفيديو قصّةٍ يُردّان بـ«تعذّرت قراءة المقطع».

### ٣٫٢ Node

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs        # ٢٢ كما في render.yaml
```

### ٣٫٣ Postgres

القاعدة على الخادم نفسه، فتسمع على `localhost` وحده ويُتّصل بها عبر
مقبس يونكس أو `127.0.0.1` — لا عنوان خارجيّ ولا شهادة بينهما.

```bash
sudo -u postgres createuser athar --pwprompt
sudo -u postgres createdb athar --owner athar
```

وفي `postgresql.conf` (الأرقام لخادمٍ ١٦ GB):

```
listen_addresses = 'localhost'
shared_buffers = 4GB                  # ربع الرام
effective_cache_size = 12GB           # ثلاثة أرباعها
work_mem = 16MB
maintenance_work_mem = 512MB
random_page_cost = 1.1                # NVMe لا قرصٌ دوّار
max_connections = 120                 # المجمّع يحرسها، فلا حاجة لأكثر
wal_compression = on
```

### ٣٫٤ PgBouncer

القاعدة صارت محلّيّة، فقيمةُ المجمّع لم تعد في زمن الشبكة بل في **سقف
الاتّصالات**: كلّ نسخة Prisma تفتح مجمّعها الخاصّ، ونسختان أو ثلاثٌ
تلتهم `max_connections` وتترك القاعدة ترفض الجميع.

```ini
# /etc/pgbouncer/pgbouncer.ini
[databases]
athar = host=/var/run/postgresql dbname=athar

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 25
listen_addr = 127.0.0.1
listen_port = 6432
```

> **قبل الاعتماد عليه**: وضعُ `transaction` يمنع العبارات المُحضَّرة،
> وPrisma يستعملها. جرّب المسار كاملاً على الخادم بعد التركيب — إن ظهر
> `prepared statement "s0" already exists` فالعلاج إمّا `?pgbouncer=true`
> في الرابط وإمّا `pool_mode = session`. لا تكتشف هذا بعد الإطلاق.

### ٣٫٥ Redis

يسمع على `localhost`، ومهمّته ما يُكتب كثيراً ويُقرأ كثيراً ولا يستحقّ
صفّاً في القاعدة: ختمُ الحضور، وخبيئةُ الإشعارات، وحدُّ المعدّل. وفي
`/etc/redis/redis.conf`:

```
maxmemory 1gb
maxmemory-policy allkeys-lru
save ""                     # خبيئةٌ لا مخزنُ حقيقة: لا حاجة لحفظٍ على القرص
```

### ٣٫٦ Caddy والنطاق

```bash
apt install -y caddy
```

```
# /etc/caddy/Caddyfile
atharmts.com, www.atharmts.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

وفي Cloudflare: سجلّا `A` للجذر و`www` إلى عنوان الخادم، **بالوكيل
مفعَّلاً**، ووضع TLS = `Full (strict)` — فـCaddy يحمل شهادةً حقيقيّة.

### ٣٫٧ التطبيق

```bash
sudo -u athar -i
git clone https://github.com/moqbi/path.git /home/athar/app
cd /home/athar/app && scripts/ops/deploy.sh
```

(`deploy.sh` يجمع التنصيب بـpnpm والهجرات وبناءَ المشروعين وإعادةَ التشغيل —
القسم ٨.)

`/etc/systemd/system/athar-web.service`:

```ini
[Unit]
After=network.target postgresql.service pgbouncer.service
[Service]
User=athar
WorkingDirectory=/home/athar/app
EnvironmentFile=/home/athar/app/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
```

ومثلُه لخادم الواجهة البرمجيّة (`apps/api`) على منفذٍ آخر حين يُنشر.
والهجرات تُشغَّل عند النشر لا عند الإقلاع:
`npx prisma migrate deploy`.

### ٣٫٨ البيئة

في `/home/athar/app/.env` (صلاحيّتُه `600`):

```
DATABASE_URL="postgresql://athar:***@127.0.0.1:6432/athar"
AUTH_SECRET="..."
SITE_URL="https://atharmts.com"
NEXT_PUBLIC_SITE_URL="https://atharmts.com"
R2_ACCOUNT_ID=...
R2_BUCKET="athar-media"
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
ADMIN_EMAILS="..."
REDIS_URL="redis://127.0.0.1:6379"

# البريد الصادر (بريفو): تأكيدُ البريد وإعادةُ ضبط كلمة المرور.
# إمّا مفتاحُ الواجهة (xkeysib) وإمّا مفتاحُ SMTP (xsmtpsib) — لا يتبادلان.
BREVO_API_KEY="..."
# SMTP_HOST="smtp-relay.brevo.com"
# SMTP_PORT="587"
# SMTP_USER="..."
# SMTP_PASS="xsmtpsib-..."
MAIL_FROM="noreply@atharmts.com"
SUPPORT_EMAIL="support@atharmts.com"

# الدخول بمزوّد: معرّفاتُ العملاء، مفصولةً بفاصلة.
GOOGLE_CLIENT_IDS="...ios...,...android...,...web..."
APPLE_CLIENT_IDS="app.athar.mobile,app.athar.signin"
NEXT_PUBLIC_GOOGLE_CLIENT_ID="...web..."
SNAP_CLIENT_ID="..."
TIKTOK_CLIENT_KEY="..."
TIKTOK_CLIENT_SECRET="..."

# مفاتيحُ آبل على الخادم — كلٌّ اختياريّ، وبلاه يعمل البديل (القاعدة ١٠٢).
APPLE_TEAM_ID="..."
# حذفُ حساب آبل (القاعدة ٢٠٨).
APPLE_KEY_ID="..."
APPLE_KEY_PATH="/home/athar/keys/apple.p8"
# بحثُ Apple Music مع دِيزر (القاعدة ٣٠٤).
MUSICKIT_KEY_ID="..."
MUSICKIT_KEY_PATH="/home/athar/keys/musickit.p8"
# خرائطُ آبل من الخادم: المدينةُ والدولةُ والبحثُ بالاسم (القاعدة ٣٨٠).
# الآيفونُ يسأل MapKit على جهازه بلا مفتاح؛ وهذا لأندرويد والويب وما يُكتب على الخادم.
MAPKIT_KEY_ID="..."
MAPKIT_KEY_PATH="/home/athar/keys/mapkit.p8"

# مفاتيحُ ما بعد ٠٫١٫٥ (CHANGELOG.md): جرسُ مجموعات الملصقات الجديدة لكلّ الناس،
# وجرسُ المناسبات الوطنيّة (off · staff · all — بقرار المالك)،
# وأدنى إصدارٍ يُقبل (فارغ = لا إلزام؛ 0.1.5 يُلزم من بقي على ٠٫١٫٣ بالتحديث).
STICKER_BELL="all"
NATIONAL_BELL="off"
MIN_IOS_VERSION=""
```

> **مفتاحُ خرائط آبل** (developer.apple.com ← Keys ← ＋ ← **Maps** — ويُربط بـMaps ID من
> Identifiers): الأمرُ يسأل عن معرّف المفتاح ويُلصق فيه الملفّ — كـ٨٫٢:
>
> ```bash
> ENV=/home/athar/app/.env; setkey() { sed -i "/^$1=/d" "$ENV"; echo "$1=\"$2\"" >> "$ENV"; }
> read -rp "Maps Key ID: " KID && setkey MAPKIT_KEY_ID "$KID"
> grep -q '^APPLE_TEAM_ID=..' "$ENV" || { read -rp "Apple Team ID: " TID && setkey APPLE_TEAM_ID "$TID"; }
> mkdir -p /home/athar/keys && echo "الصق ملف .p8 كاملاً ثم Enter ثم Ctrl+D:" && cat > /home/athar/keys/mapkit.p8
> chown -R athar:athar /home/athar/keys && chmod 700 /home/athar/keys && chmod 600 /home/athar/keys/mapkit.p8
> setkey MAPKIT_KEY_PATH /home/athar/keys/mapkit.p8 && systemctl restart athar-api athar-web && echo تم
> ```
>
> والتحقّقُ: `journalctl -u athar-api -n 100 | grep apple-maps` — لا سطرَ يعني أنّ الرمزَ قُبل،
> و`token 401` يعني مفتاحاً بلا خدمة Maps أو معرّفاً خطأ.

> **تيك توك** (developers.tiktok.com ← تطبيق ← Login Kit، نطاقُ `user.info.basic`):
> عنوانُ العودة في «Redirect URI» على منصّة Web — **واحدٌ للويب والجوّال**:
> `https://atharmts.com/app/api/tiktok/finish`. والسرُّ في `.env` على الخادم
> وحده — لا في التطبيق ولا في المستودع.

> **ونطاقُ المرسِل يُثبَت في بريفو أوّلاً** (Senders & Domains): سجلّا
> DKIM وSPF على `atharmts.com`، وإلّا رُفض الإرسال أو ذهب إلى «المهملات».
> والرسائلُ تحمل روابط مطلقة، فبلا `SITE_URL` لا تُرسَل أصلاً.

> **وعنوانُ الخادم يُسجَّل في بريفو** (`app.brevo.com/security/authorised_ips`):
> مفتاحُها مقصورٌ على عناوين مسجَّلة، فترّد ٤٠١ بـ«unrecognised IP address»
> والمفتاحُ سليم. ويُسجَّل **العنوانان** — IPv4 وIPv6 — فالخادم يخرج
> بأيّهما حسب الوجهة، وأوّلُ ما جرّبناه خرج بالسادس.
> وهذا فخٌّ صامت: لا شيء يظهر للمستخدم إلا «تحقّق من بريدك»، والسببُ
> سطرٌ في `journalctl -u athar-web | grep '[mail]'` وحده. فإن أُعيد
> تنصيبُ الخادم أو تغيّر عنوانه، يُسجَّل الجديد قبل أن يُسأل «لماذا وقف
> البريد».

و`EXPO_PUBLIC_SITE_URL="https://atharmts.com"` في بناء الجوّال. ولا
نطاقَ يُكتب في الكود (القاعدة ١٠٥).

---

## ٤. نقل البيانات من Render

```bash
# من جهازك، بالرابط الخارجيّ لقاعدة Render
pg_dump "postgresql://...frankfurt-postgres.render.com/...?sslmode=require" \
  -Fc -f athar.dump

scp athar.dump root@<ip>:/tmp/
sudo -u postgres pg_restore -d athar --no-owner --role=athar /tmp/athar.dump
```

ثمّ `npx prisma migrate deploy` ليستوي جدول الهجرات، وتأكّد من
`scripts/promote-admins.ts`: البذرة محروسةٌ بقاعدةٍ فارغة، فقاعدةٌ
عامرةٌ تُنقل قد تترك الجميع بلا دور — وهذا ما عطّل اللوحة على Render
من قبل (القاعدة ١٣).

**ولا تفتح الاتّصال الخارجيّ لقاعدة Render إلّا لحظة النقل**:
`ipAllowList` عندها فارغة الآن، أي لا اتّصال خارجيّ أصلاً.

---

## ٤ب. المفاتيح: أيُّها أين

**لا يدخل المستودعَ منها شيء** (`.gitignore` يمنعها): مكانُها متغيّراتُ
البيئة على الخادم، وأسرارُ EAS في بناء الجوّال.

| الملفّ | لماذا | أين يوضع |
|---|---|---|
| `*-firebase-adminsdk-*.json` | إرسالُ الإشعارات من خادمنا إلى فايربيس | متغيّرُ بيئةٍ على الخادم (المحتوى كلُّه في سطرٍ واحد، أو مسارٌ إلى ملفٍّ خارج المستودع) |
| `google-services.json` | يعرّف تطبيقَ أندرويد بفايربيس | بناءُ الجوّال (سرُّ ملفٍّ في EAS) |
| `GoogleService-Info.plist` | مثلُه لآبل | بناءُ الجوّال |
| `AuthKey_XXXXXXXXXX.p8` | مفتاحُ آبل: إمّا الإشعارات (APNs) وإمّا «الدخول بحساب آبل» | متغيّرُ بيئة، ومعه معرّفُ المفتاح ومعرّفُ الفريق |

و**مفتاحُ آبل لا يُعرف من محتواه لأيِّ شيءٍ هو**: الملفّان متطابقان في
الشكل (مفتاحُ EC واحد)، والفرقُ في لوحة آبل وحدها — فيُسمّى كلٌّ منهما
بدوره حين يُحفظ، ويُكتب معه معرّفُه. ولا يُنزَّل مفتاحُ آبل مرّتين، فمن
أضاعه أنشأ غيرَه وأبطل القديم.

> ومفتاحٌ مرّ في محادثةٍ أو بريدٍ أو محفوظاتِ أداة يُعدّ مكشوفاً:
> يُستبدل من لوحته (فايربيس ← حسابات الخدمة ← مفتاحٌ جديد ثمّ حذفُ
> القديم) قبل أن يُوضع في الإنتاج. الاستبدالُ دقيقة، وأثرُ التسريب
> يبقى.

## ٤ج. التنبيهات

الخادم يرسل إلى خدمة Expo، وهي تعرف أيُّ رمزٍ لأيّ منصّة. فما يلزم
مرّةً واحدة:

```bash
# مفتاحُ آبل للتنبيهات (.p8) ومعه معرّفُه ومعرّفُ الفريق
eas credentials -p ios      # Push Notifications ← Upload

# حسابُ خدمة فايربيس (FCM v1) لأندرويد
eas credentials -p android  # FCM V1 service account key ← Upload
```

ولا مفتاحَ في خادمنا ولا في المستودع: الإرسال بلا استيثاقٍ إلى
`exp.host`، والرمزُ نفسه هو العنوان. ومن أراد إغلاق البابَ أكثر يضيف
«Expo Access Token» ويرسله في الرأس.

> **والمحاكي لا يستقبل تنبيهاً**: التجربة على جهازٍ حقيقيّ بنسخةٍ
> مبنيّة (`eas build`)، لا في Expo Go.

## ٥. النسخ الاحتياطيّة

خادمٌ واحد يعني أنّ النسخة الاحتياطيّة هي الفرق بين عطلٍ وكارثة.
ثلاث طبقات:

1. **`pg_dump` يوميّاً إلى R2** — والسكربتان جاهزان في المستودع:
   `scripts/ops/backup-db.sh` و`restore-db.sh`، ومعهما وحدتا systemd.

   ```bash
   apt install -y rclone
   rclone config   # نوع: s3 ← مزوّد: Cloudflare R2 ← المفاتيح نفسها
   systemctl enable --now athar-backup.timer
   ```

   و**الدلو غير دلو الملفّات** (`athar-backups` في أوروبا): خلطُهما
   يجعل خطأً في مسارٍ يمحو الاثنين. وبياناتُ النسخ بياناتٌ شخصية، فلا
   تُترك تهبط حيث يقع الافتراض.

   > **وفخُّ نطاق الاتحاد الأوروبيّ**: دلوٌ أُنشئ بـJurisdiction: EU
   > **لا يُرى على العنوان المعتاد** — لا في القوائم ولا بالقراءة.
   > عنوانُه `https://<account>.eu.r2.cloudflarestorage.com`، ودلو
   > الملفّات على `https://<account>.r2.cloudflarestorage.com`. فيُكتب
   > في إعداد `rclone` عنوانُ الاتحاد صراحةً، وإلّا ردّ «لا يوجد هذا
   > الدلو» والنسخُ لا تُرفع — ولا يُكتشف ذلك إلا يوم الحاجة.
   >
   > ولذلك يبقى `R2_ENDPOINT` في بيئة التطبيق على العنوان المعتاد:
   > الملفّات ليست في نطاق الاتحاد، والسكربتُ وحده يكلّم دلو النسخ.
2. **أرشفة WAL** إن أردت استعادةً إلى لحظةٍ بعينها لا إلى ليلة أمس.
3. **لقطة Hetzner** للنظام كلّه — وهي **ليست** نسخةً آمنةً للقاعدة
   بذاتها (لقطةُ قاعدةٍ تعمل قد تخرج غير متّسقة)، فهي لاستعادة
   الخادم لا لاستعادة البيانات.

> ونسخةٌ لم تُستعَد ليست نسخة: جرّب الاستعادة على خادمٍ مؤقّت مرّةً
> عند التركيب، ثمّ كلّ ثلاثة أشهر.

---

## ٦. ثلاثة إصلاحات في الكود تسبق أيّ ترقيةٍ للعتاد

عند عشرات الآلاف من النشطين، هذه تكسر قبل أن يضيق الخادم:

1. **ختمُ الحضور** (القاعدة ٣١) يكتب في `User` مرّةً كلّ دقيقة لكلّ
   نشط. عند ٦٠ ألفاً = ألفُ كتابةٍ في الثانية على أكثر الجداول قراءةً،
   تُكبّر WAL وتُتعب `autovacuum`. مكانُه Redis، ويُنزَّل إلى القاعدة
   كلّ بضع دقائق.
2. **الملفّات تمرّ بالتطبيق** (القاعدة ١٠٣): هي بندُ النطاق الأكبر
   وأثقلُ ما على الخادم. البديل الذي يحفظ القاعدة: عاملٌ على حافّة
   Cloudflare يفحص الجلسة ويقدّم من R2 مباشرةً — يبقى الفحص ولا تحمل
   خوادمك البكسلات. وهو قرارُ المالك لأنّه يمسّ قاعدةً مكتوبة.
3. **الإشعارات تُشتقّ** (القاعدة ٢٥) في كلّ فتحة تبويب. تحتاج خبيئةً
   ٣٠–٦٠ ثانية في Redis، وإلّا صار تبويب الإشعارات أثقل من الخطّ
   الزمنيّ نفسه.

---

## ٧. المراقبة

أقلُّ ما يكفي: تنبيهٌ على امتلاء القرص (٨٠٪)، وعلى ارتفاع تأخّر
الاستعلامات، وعلى توقّف أيّ من الخدمات الأربع. و`log_min_duration_statement
= 500` في Postgres يكتب لك الاستعلامات البطيئة وحدها — منها يُعرف أين
ينقص فهرس، وهو أرخص من ترقية الخادم.

---

## ٨. التشغيل اليوميّ — أوامرُ جاهزة

كلُّ أمرٍ هنا يُلصق **بالروت** إلا ما قيل غيرُه. وحسابُ `athar` بلا كلمة
مرور، فـ`sudo` منه يسأل عن كلمةٍ لا وجود لها: ادخل الروت (`su -` أو SSH
باسم root) ثمّ الصق.

### ٨٫١ نشرُ الويب والخادم بعد كلّ دمجٍ في `main`

```bash
sudo -iu athar git -C app pull origin main && bash /home/athar/app/scripts/ops/release.sh
```

سطرٌ واحدٌ قصير يُكتب في كونسول Vultr من الجوّال كما يُلصق في SSH.
`release.sh` يبني بـathar (`deploy.sh` بـ`SKIP_RESTART=1`): ينصّب الاعتماديات
بـpnpm، ويطبّق الهجرات **قبل** التشغيل، ويبني التطبيق ثمّ الموقع — ثمّ كروت:
يعيد تشغيل الخدمات الثلاث، ويفحص `Caddyfile` ثمّ ينسخه ويعيد تحميل Caddy،
ويسأل الثلاث حتى نصف دقيقة. والنجاحُ في آخره «✔ تمّ النشر». و`deploy.sh` وحده
كان ينتهي بـ`sudo systemctl` وathar بلا sudo، فيُبنى كلُّ شيء ولا يُعاد تشغيل شيء. وما لم يتغيّر في المتصفّح بعده يُحدَّث بـ
Ctrl+Shift+R — Cloudflare والمتصفّح يحتفظان بالقديم.

> **`EACCES: permission denied` في الاعتماديات** = ملفّاتٌ يملكها الروت داخل
> المستودع (يتركها بناءُ EAS أو `npx` بالروت هناك). الحلّ ثمّ إعادةُ النشر:
>
> ```bash
> chown -R athar:athar /home/athar/app
> ```

### ٨٫٢ تبديلُ مفتاحٍ في `.env` (مثالُه معرّفُ سناب)

الأمرُ يسأل عن القيمة بنفسه فلا تُنسخ أمثلةٌ إلى الملفّ:

```bash
read -rp "SNAP Client ID: " ID && sed -i "s|^SNAP_CLIENT_ID=.*|SNAP_CLIENT_ID=\"$ID\"|" /home/athar/app/.env && grep '^SNAP_CLIENT_ID=' /home/athar/app/.env && systemctl restart athar-api athar-web athar-site && echo "تم"
```

والنمطُ نفسه لأيّ مفتاح: غيّر الاسمَ في الموضعين. ومتغيّرٌ يُقرأ وقت التشغيل
(`process.env` في الخادم) يكفيه إعادةُ التشغيل، و`NEXT_PUBLIC_*` يُدمج وقت البناء
فيحتاج `deploy.sh`. **وسناب اليوم بمعرّف الإنتاج** بعد اعتمادها (القاعدة ١٧٢):
فارغُه يُخفي الزرّ، وخطؤه يُظهره ويُفشل الدخول.

### ٨٫٣ بناءُ الجوّال ورفعُه إلى آبل

**قبل كلّ بناء**: `npx expo-doctor` (القاعدة ١٢٤)، ووحدةٌ أصليّة جديدة ترفع
`version` في `apps/mobile/app.json` (القاعدة ٢٣٩) — وإلّا وصلها تحديثٌ لا تحمله.

**يُبنى من نسخةٍ للروت لا من `/home/athar/app`**: الروت يترك ملفّاتٍ يملكها في
المستودع فيسقط `deploy.sh` بعده (٨٫١). نسخةٌ منفصلة مرّةً واحدة:

```bash
git config --global --add safe.directory '*'
git clone https://github.com/moqbi/path.git /root/athar-build   # مرّةً واحدة
cd /root/athar-build && git pull origin main && pnpm install --frozen-lockfile
cd apps/mobile && npx expo-doctor
```

**الحسابُ عند آبل فرديّ لا شركة**: حيث يُكتب نوعُ الفريق فهو
`EXPO_APPLE_TEAM_TYPE=INDIVIDUAL`، لا `COMPANY_OR_ORGANIZATION`.

**App Group يُفعَّل باليد مرّةً واحدة** (منذ ٠٫١٫٤ — امتدادُ المشاركة، القاعدة ٣٠٦):
EAS لا يقدر عليه بمفتاح الـAPI («Failed to patch capabilities: APP_GROUPS»).
في developer.apple.com ← Identifiers: أنشئ App Group `group.app.athar.mobile`،
وفعّله على `app.athar.mobile`، وأنشئ `app.athar.mobile.share-extension` به. ثمّ
يُبنى بـ`EXPO_NO_CAPABILITY_SYNC=1` أمامَ الأمر، وملفُّ التوقيع الجديد يُقبل (Y).

**الطريقُ الأوّل — EAS يبني ويرفع**:

```bash
eas build --platform ios --profile production --auto-submit
```

وحين يسأل «Do you want to log in to your Apple account?» أجب **n**: الشهاداتُ
محفوظةٌ عند EAS ولا تحتاج دخولاً (ورسالةُ التحقّق الثنائيّ من آبل تفشل هنا).
ورقمُ البناء يزيد وحده (`autoIncrement` و`appVersionSource: remote`).

**الطريقُ الثاني — حين يعلق الرفعُ عند EAS**: البناءُ بلا `--auto-submit`، ثمّ
الرفعُ من الخادم مباشرةً بمفتاح App Store Connect المحفوظ عليه:

```bash
# بـathar (المفتاحُ في /home/athar/keys/AuthKey.p8، صلاحيّتُه 600)
cd ~/app
curl -L -o athar-<رقم البناء>.ipa "<رابط ملفّ IPA من صفحة البناء في EAS>"
node scripts/ops/upload-ipa.mjs ./athar-<رقم البناء>.ipa 6814671198 <الإصدار> <رقم البناء>
```

السكربتُ يسأل عن **Key ID** و**Issuer ID** (من App Store Connect ← Users and
Access ← Integrations ← App Store Connect API)، ويوقّع بالمفتاح محلّياً ولا يرسله.
و`AuthKey_SIWA.p8` في المجلّد نفسه **مفتاحُ الدخول بآبل لا مفتاحُ الرفع** — لا
يتبادلان (القسم ٤ب).

### ٨٫٤ تحديثٌ بلا بناء (OTA)

ما يمسّ جافاسكربت وحدها يصل بتحديثٍ لا بنسخةٍ جديدة، ويُطبَّق من أوّل فتح
(القاعدة ٢٧٥). يُنشر من GitHub ← Actions ← **OTA update** ← Run workflow ←
القناة `production` (بقرار المالك وحده) أو `development`. ويصل إلى البناءات
**بالإصدار نفسه** فقط: تحديثُ ٠٫١٫٥ لا يصل إلى ٠٫١٫٣، ومن بقي عليه يحتاج المتجر.

والتحديثُ **للجهازين معاً** (`--platform all`): آبل وبناءُ هواوي على القناة نفسها.
ويُحزَم على عامل GitHub فلا يأخذ من دقائق Expo شيئاً — وهو الطريقُ حين تنفد دقائقُ CI/CD
في خطّة Expo المجّانيّة (نفدت في نوفمبر ٢٠٢٦ وتتجدّد أوّل ديسمبر)، وسرُّ `EXPO_TOKEN` في
أسرار المستودع.

والطريقُ الآخر من expo.dev ← Workflows ← `prod-update.yml` (أو `dev-update.yml`) على
`main` — الملفّان في `apps/mobile/.eas/workflows` — ويأخذ من دقائق Expo. ونشرُ الخادم **قبل** تحديثٍ يحتاج
بابَه الجديد: تحديثٌ يسبق خادمه يسأل باباً لا يجده.

### ٨٫٥ صورُ المتجر

لقطاتُ App Store بالمقاسات السبعة (6.9 و6.7 و6.5 بمقاسيه و6.3 و6.1 و5.5)
تُصنع من لقطاتِ جهازٍ حقيقيّ بقالبٍ واحد: عنوانٌ بـTajawal فوق هاتفٍ في الوسط
على أرضية الشريط الداكنة. وPNG بلا شفافية — آبل تردّ ما فيه قناةُ ألفا.

### ٨٫٦ اللوحة: التحقّقُ الثنائيّ وحمايتُها (القاعدة ٤٩٣)

كلُّ من له صلاحيةٌ في اللوحة يضبط تطبيقَ رموزٍ مع أوّل دخولٍ بعد النشر، ثمّ يكتب
رمزاً كلَّ اثنتي عشرة ساعة. **اضبطه أنت أوّلاً بعد النشر** — قبل الضبط من يملك
جلستك يستطيع أن يضبطه هو.

**مشرفٌ فقد جوّاله:** صفحةُ حسابه في اللوحة ← «الإجراءات» ← «أعد ضبط التحقّق الثنائيّ».

**المالكُ نفسُه فقد جوّاله:** من الخادم:

```bash
sudo -iu athar psql "$DATABASE_URL" -c \
  "UPDATE \"User\" SET \"totpSecret\" = NULL, \"totpStep\" = NULL WHERE \"memberNo\" = 1;"
```

وتبديلُ `AUTH_SECRET` يُبطل أسرارَ التحقّق كلَّها (مشفّرةٌ بمفتاحٍ منه)، فيضبطها الجميع من جديد.

**لا Cloudflare Access أمام اللوحة** — **بقرار المالك** (نقضاً لما كان هنا من إضافته):
اللوحةُ متعدّدةُ المستخدمين تُدار من داخل التطبيق (منحُ الصلاحيات — القاعدتان ٧٣ و١١٥)،
فقائمةُ هويّاتٍ منفصلةٌ في Cloudflare لكلّ مشرفٍ لا تُجدي، والمزوّدُ الوحيد المتاح في
الحساب كان يطلب حساب Cloudflare لكلّ شخص. فالحارسُ حارسُ اللوحة نفسه: كلمةُ المرور أو
رابطُ الجوّال (`/login/enter`)، ثمّ **TOTP**، ثمّ وثوقُ الجهاز وحدُّ المحاولات (القاعدتان
٤٩٣ و١٨١). ومن يُمنح صلاحيةً من اللوحة يدخل بها، بلا أيّ إضافةٍ في Cloudflare.

**وتقسيةُ الأصل خلف Cloudflare** (١ ديسمبر ٢٠٢٦ — `AUDIT.md`؛ وهذا ما يحمي اللوحةَ
والنطاقَ كلَّه بدل Access):

1. سجلّا `A`/`AAAA` للجذر و`www` **بالوكيل** (برتقاليّ)، وSSL/TLS = **Full (strict)**.
   لا تُمرَّر سجلّاتُ البريد (`brevo*`، `img.noreply`، MX/TXT) — تبقى `DNS only`.
2. شهادةُ **Cloudflare Origin CA** مثبّتةٌ في Caddy (`scripts/ops/Caddyfile` ← `tls`،
   ومفتاحُها على الخادم `/etc/caddy/certs/origin.key` لا في المستودع)، فيوقف ACME —
   فلا يكسره قفلُ الجدار. (أنشئها من SSL/TLS ← Origin Server ← Create Certificate.)
3. جدارُ `ufw` يسمح لـ80/443 **من نطاقات Cloudflare فقط** (v4+v6، من `cloudflare.com/ips`)
   مع إبقاء SSH — فلا يُتجاوَز Cloudflare بضرب عنوان الأصل مباشرةً:
   ```bash
   for ip in $(قائمةُ cloudflare.com/ips v4+v6); do sudo ufw allow proto tcp from $ip to any port 80,443 comment cloudflare; done
   sudo ufw delete allow 80/tcp && sudo ufw delete allow 443/tcp   # احذف السماح العامّ
   ```
   وابقِ console في Vultr مفتوحةً تحسّباً لقفلِ SSH. وTRACE محظورٌ في Caddy (القاعدة ٣).
