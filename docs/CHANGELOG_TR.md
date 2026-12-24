# Istanbul Street Runner 2.0.0 — Değişiklik Raporu

| | |
|---|---|
| Uygulama adı | **Istanbul Street Runner** (eski: Istanbul Runner) |
| Paket kimliği | `com.lenstedreal.istanbulrunner` (değişmedi) |
| Sürüm | **2.0.0**, versionCode **5** (önceki: 1.0.3 / 4) |
| Dal | `v2` (CI yeşil olunca `main`'e alınır) |
| Rapor tarihi | 4 Kasım 2026 |

Bu raporda hiçbir API anahtarı, şifre, bağlantı adresi veya imzalama bilgisi yoktur.

---

## 1. Commit'ler (her biri ayrı geri alınabilir)

| Commit | İçerik |
|---|---|
| `0dd018f` | CI: MongoDB ile backend testleri, frontend kalite işi, AAB manifest denetimi |
| `09bca9f` | Backend 2.0: token kimlik, herkese açık kimlik, koşu doğrulama, takma ad denetimi, hesap silme |
| `1686672` | Betikler: veritabanı yedek/geri yükleme, 2.0 geçişi, yönetici araçları |
| `1d660a8` | Grafik 2.0: kalite profilleri, render hattı, semtler, yeni engeller ve güçlendiriciler |
| `5235902` | Türkçe/İngilizce arayüz ve oyun içi yasal sayfalar |
| `e4eefe8` | İstemci 2.0: güvenli hesap, koşu oturumu, bulut kaydı, görevler, dükkân |
| `9c7f55b` | Sürüm 2.0.0 (5): uygulama adı, Play politika düzeltmeleri |

Geri alma: `git revert <commit>`; sürüm commit'i geri alınırsa uygulama 1.0.3 kimliğine döner.

---

## 2. Grafik ve oyun motoru

**Kalite profilleri** (`frontend/src/game/quality/profiles.ts`): Ultra, Yüksek, Orta, Düşük, Çok düşük ve **Otomatik**.
Otomatik mod ilk koşunun 2.–10. saniyelerinde FPS ölçer ve profili seçer; ölçümden önce Orta kullanılır.

| Profil | İç çözünürlük (kısa kenar) | Gölge | Son işlem | Görüş mesafesi |
|---|---|---|---|---|
| Ultra | 1080 px | 2048 | Bloom + MSAA 4× + grenli renk | 220 m |
| Yüksek | 900 px | 1024 | Bloom + renk ayarı | 190 m |
| Orta | 720 px | 1024 | Renk ayarı + vinyet | 170 m |
| Düşük | 540 px | yok | Renk ayarı + vinyet | 150 m |
| Çok düşük | 420 px | yok | yok | 120 m, 30 FPS |

- **Dinamik çözünürlük** (`quality/scale.ts`): kare süresi hedefi aşarsa iç çözünürlük %10 adımlarla profilin tabanına kadar düşer, rahatlayınca geri çıkar.
- **FPS sınırı**: 30 / 60; 120 Hz ekranda 60 FPS sınırı doğru çalışır.
- **Sabit zaman adımı** (`timestep.ts`): fizik ve çarpışma her cihazda 1/120 s adımlarla aynı davranır.
- **Render hattı** (`render/pipeline.ts`): sahne bir render hedefine çizilir, tek tam ekran geçişte ACES ton eşleme, sRGB çıkış, renk ayarı, vinyet, gren, çarpma flaşı ve (Yüksek/Ultra) bloom uygulanır. Üçüncü karede ekranın ortası okunur; görüntü gelmediyse oyun otomatik olarak doğrudan çizime döner ve o profil "güvensiz" olarak işaretlenip bir alt profile inilir.
- **Çizim çağrısı azaltma** (`merge.ts`): sokak parçaları ~90 çağrıdan ~13'e, tramvay 33'ten 3'e indi; altınlar tek instanced mesh.
- **Gölgeler**: canlı açma Expo GL'de çöktüğü için (bilinen `drawBuffers` hatası) gölge açma ve kalite değişikliği ana menüde GL görünümü yeniden kurularak uygulanır. Kapatma anında uygulanır.

**Semtler** (`districts.ts`, `world.ts`): Beyoğlu·İstiklal, Karaköy·Galata, Eminönü·Sirkeci, Galata Köprüsü, Boğaz kıyısı·Ortaköy. Her birinin gökyüzü, sis, ışık, bina renkleri, cumba/balkon/kubbe oranı, sokak dokusu, deniz ya da korkuluk kenarı ve ufuk silueti (Galata Kulesi, cami, Haliç, asma köprü) ayrıdır.

**Yeni engeller (13)**: dondurmacı, sokak kedisi, balık kasaları, çiçekçi arabası, güvercinler, hamal, seyyar tabla, olta misinaları, yem kovaları, otobüs, kumpir standı, scooter, bank. Tramvay, otobüs ve scooter oyuncuya doğru gelir (32 m'den itibaren).
**Eski 5 engelin çarpışma kutuları 1.0 ile birebir aynı** (birim testle korunuyor).

**Yeni mekanikler**:
- Martı Kanadı: 7 sn uçuş, gökyüzünde altın hattı.
- Uçan Halı: 9 sn süzülme, alçak engelleri aşar, bir çarpmayı karşılar.
- Sendeleme: şerit değiştirirken engelin yanına sürtünce oyun bitmez, 8 sn martı peşine düşer; bu sürede ikinci sürtünme oyunu bitirir.
- Vapur jetonu: her koşuda en fazla bir parça; bir semtte 3 parça sıradaki semti açar (İskele ekranı).
- İlk karşılaşma ipuçları, altın parıltıları, koşucu kıyafetleri (4 koşucu, şapka, ceket, ayakkabı).
- Engel sıraları tohumlu rastgele sayı üretecinden gelir; 10.000 sıralık testte her sıra adil (en az bir geçilebilir şerit).

Korunan mekanikler: şerit, zıplama, eğilme, mıknatıs, x2, kalkan, anahtar, 1-2-4-8-16 anahtarla devam, en fazla 5 devam, reklamla devam, duraklatma, Ayarlar'dan dönünce koşunun sürmesi, menü animasyonu.

---

## 3. Hesap, sıralama ve backend

- **Hesap güvenliği**: 2.0 istemci ilk açılışta eski profili (oyuncu kimliği + arkadaş kodu) bir kez sahiplenir ve telefonda SecureStore'da tutulan bir oturum anahtarı alır. Sunucuda anahtarın yalnızca SHA-256 özeti tutulur. Sıralamada artık gerçek oyuncu kimlikleri ve arkadaş kodları görünmez; rastgele herkese açık kimlik kullanılır.
- **Mevcut oyuncular korunur**: hiçbir hesap, arkadaş kodu, skor, altın veya arkadaşlık silinmez. 1.0.x istemciler sahiplenilmemiş hesaplarla çalışmaya devam eder; sahiplenilmiş hesaba eski sürümden yazma "uygulamayı güncelle" mesajı verir.
- **Aynı hesap iki telefonda**: ikinci telefon "Hesap başka bir cihazda" ekranı görür: aktarma kodu (24 saat, tek kullanımlık) ya da yeni profil.
- **Hile önleme**: her koşu sunucudan alınan bir oturumla başlar; süre, mesafe, skor, altın ve devam sayısı fiziksel sınırlarla karşılaştırılır. Doğrulanmayan koşu sıralamaya girmez; 3 işaretten sonra oyuncu sıralamadan gizlenir. Eski sürüm için 250.000 skor tavanı ve sıklık sınırı.
- **Çevrimdışı koşu**: en fazla 5 koşu 3 saate kadar kuyrukta bekler, bağlantı gelince gönderilir. Sonuç ekranı "sıralamaya eklendi / gönderilecek / doğrulanamadı" der.
- **Bulut kaydı**: anahtarlar, harcanan/kazanılan altın, semt ilerlemesi ve kıyafetler hesapla telefonlar arasında taşınır; çakışmada birleştirilir.
- **Hoş geldin paketi**: 50 anahtar artık sunucu üzerinden bir kez verilir (`REVENUECAT_SECRET_KEY` tanımlıysa abonelik sunucuda da doğrulanır).
- **Arkadaşlar**: çevrimiçi rozeti (ayar kapatılabilir), engelleme, takma ad şikâyeti; arkadaş listesi sınırı 200.
- **Takma ad denetimi**: Türkçe karakter ve leetspeak dönüşümleriyle küfür/hakaret ve ayrılmış adlar engellenir.
- **Hesap silme**: oyun içinden ve e-postayla; sunucudaki tüm hesap verileri silinir.
- **Sağlık uçları**: `/health` (veritabanına dokunmaz, Render için) ve `/ready`.
- **Hız sınırları**: IP ve işlem başına (oyuncu oluşturma, sahiplenme, arkadaş ekleme, koşu, şikâyet vb.).
- **Sürücü**: kullanımdan kalkan Motor yerine PyMongo Async API (`pymongo==4.18.2`).

Plandan sapma: hesap silinince ödül defteri (ledger) kayıtları anonimleştirilmek yerine tamamen silinir. Bu, aynı kişinin yeni hesapla hoş geldin paketini tekrar alabilmesi anlamına gelir; kabul edilebilir küçük bir risk.

---

## 4. Reklam, abonelik ve politika

- **UMP onayı** reklam SDK'sından önce alınır; AdMob ölçümü onaydan sonra başlar (`delayAppMeasurementInit`). AB kullanıcıları için Ayarlar → Gizlilik → Reklam gizlilik seçenekleri.
- **Test reklamları**: CI derlemeleri varsayılan olarak Google test reklamı gösterir. Play'e gidecek derlemede GitHub değişkeni `EXPO_PUBLIC_ADS_TEST_MODE` = `0` yapılır.
- **Ara reklam**: yalnızca oyun bitince ve reklam zaten yüklenmişse; yüklenmemişse bir sonraki oyun sonuna kalır, oyuncu beklemez.
- **Abonelik**: fiyat Google Play'den okunur (sabit "199 ₺" kaldırıldı), otomatik yenileme ve iptal metni gösterilir, hata mesajları sadeleşti, bitiş tarihi izlenir, satın alımlar oyuncu hesabına bağlanır (`Purchases.logIn`).
- **İzinler**: RECORD_AUDIO, SYSTEM_ALERT_WINDOW, depolama, biyometrik ve FOREGROUND_SERVICE_MEDIA_PLAYBACK engellendi; expo-audio'nun medya servis kaydı manifestten çıkarıldı. CI, AAB'de bu izinleri ve servisi bulursa derlemeyi kırmızıya çevirir.
- **Gizlilik politikası, kullanım koşulları, lisanslar ve kaynaklar, hesap silme**: oyunda Ayarlar → Gizlilik altında TR/EN; aynı metinlerden `docs/` web sayfaları üretilir (`scripts/build_legal_pages.py`).

---

## 5. Değişen ve eklenen dosyalar

**Backend**: `backend/server.py`, `backend/app/` (main, config, db, deps, models, services, security, anticheat, moderation, missions, ratelimit, revenuecat, routes_legacy, routes_v2), `requirements-api.txt`, `requirements-dev.txt`, `pytest.ini`, `tests/unit`, `tests/api`, `.env.example`.

**Betikler**: `scripts/backup_mongo.py`, `restore_mongo.py`, `migrate_v2.py`, `admin_tools.py`, `verify_aab.py`, `build_legal_pages.py`.

**Oyun motoru**: `frontend/src/game/engine.ts`, `world.ts`, `objects.ts`, `runner.ts`, `constants.ts`; yeni `districts.ts`, `patterns.ts`, `merge.ts`, `rng.ts`, `timestep.ts`, `quality/profiles.ts`, `quality/scale.ts`, `render/pipeline.ts`.

**İstemci**: `src/api.ts`, `src/profile.tsx`, `src/subscription.ts`, `src/ads/*`; yeni `src/cloudsave.ts`, `src/progress.ts`, `src/wardrobe.ts`, `src/i18n/*`, `src/legal/*`.

**Ekranlar**: `app/index.tsx`, `app/settings.tsx`, `app/leaderboard.tsx`, `app/_layout.tsx`; yeni `app/pier.tsx`, `shop.tsx`, `missions.tsx`, `privacy.tsx`, `terms.tsx`, `licenses.tsx`, `delete-account.tsx`.

**Bileşenler**: MainMenu, Hud, GameOverSheet, ReviveSheet, IntroOverlay, TutorialOverlay, error-boundary; yeni Toast, LegalScreen, ScreenHeader.

**Yapılandırma**: `frontend/app.json`, `package.json`, `package-lock.json` (yalnız sürüm alanı), `tsconfig.json`, `.env.example`, yeni `plugins/withAndroidManifestCleanup.js`, `.github/workflows/android-apk.yml`, `.github/workflows/backend.yml`, `.gitignore`.

**Web**: `docs/privacy-policy.html` (yeniden yazıldı), yeni `terms.html`, `licenses.html`, `delete-account.html`, `index.html`.

Bağımlılık eklenmedi veya güncellenmedi (yalnız backend'de Motor → PyMongo).

---

## 6. Test sonuçları

Bu ortamda **çalıştırılan** testler:

| Test | Sonuç |
|---|---|
| Backend birim testleri (moderation, anticheat, security, missions) | 59/59 geçti |
| Backend uç senaryoları (sahte Mongo ile tüm v1/v2 rotaları) | 0 hata |
| Frontend birim testleri (`npm test`: RNG, zaman adımı, 10.000 adil sıra, çarpışma kutuları, kalite profilleri, dinamik çözünürlük, jeton ilerlemesi, dükkân, bulut kaydı birleştirme, koşu kuyruğu, TR/EN anahtar eşleşmesi, kodda kullanılan her anahtar, yasal metin yapısı) | 22/22 geçti |
| Oyun motoru tür denetimi (three.js için gevşek tür tanımıyla) | 0 hata |
| Arayüz tür denetimi (yerel kütüphaneler için gevşek tür tanımıyla) | kendi kodumuzda hata yok |
| GitHub Actions dosyaları (`actionlint`) | geçti |
| Manifest temizleme eklentisi (taklit config-plugins ile) | servis `tools:node="remove"` ile çıkarılıyor |
| AAB denetleyici (`verify_aab.py`) 1.0.3 AAB üzerinde | 7 yasaklı izni ve medya servisini doğru buldu |
| Web gizlilik sayfası 390 px genişlikte | taşma yok |

**Yalnızca CI'da çalışacak** testler (gerçek bağımlılıklar gerekli): backend API testleri gerçek MongoDB 7 ile, `tsc --noEmit`, `expo lint`, gerçek three.js ile sahne kurma testleri (5 test: her engel, güçlendirici, martı, her koşucu görünümü, her semt × her detay seviyesi, geometri birleştirme), APK + AAB derlemesi ve AAB manifest denetimi.

**Yapılmayan testler**: gerçek Android cihazda oynanış, FPS, render hattı öz-testi, reklam ve abonelik akışları test edilmedi. AdMob, RevenueCat, Play Console, MongoDB Atlas ve Render panellerine erişimim yok; bunlardaki ayarlar doğrulanmadı.

---

## 7. Kalan riskler

1. **Render hattı yalnızca cihazda doğrulanabilir.** Expo GL'de render hedefi gölge haritasıyla zaten kullanılıyor, yine de bir sürücü uyumsuzsa öz-test doğrudan çizime döner. Ultra'daki MSAA en riskli kısım (yalnız elle seçilince açılır).
2. **Sokak parçası yeniden birleştirme** her ~2 saniyede bir yapılır; çok zayıf telefonlarda kısa takılma olabilir. Çok düşük profil detayı azaltır.
3. ~~**NCS müzikleri**: NCS kuralları oyunlarda ticari kullanım için ayrı lisans istiyor.~~ **2.0.1'de kapandı:** NCS parçaları çıkarıldı, oyunda yalnızca LenstedReal'in özgün müzikleri var (bkz. §15).
4. **KVKK**: yurt dışına aktarım için standart sözleşmenin imzalanıp 5 iş günü içinde Kurul'a bildirilmesi gerekir (politika metni buna dayanıyor).
5. **Render ücretsiz plan**: 15 dk sonra uyur, ilk istek ~1 dk sürebilir. Oyun "sunucu uyanıyor" gösterir ve beklemeden oynatır; kalıcı çözüm Starter planı.
6. **Uçuş, halı ve sendeleme dengesi** cihazda oynanarak ayarlanmalı.
7. Repodaki `.gitconfig` kişisel ad ve e-posta içeriyor; istersen kaldır.
8. Atlas veritabanı şifresini değiştirmen önerilmişti.

---

## 8. Yayın adımları (sırayla)

1. `v2` dalını gönder → GitHub Actions: backend testleri + APK/AAB.
2. APK'yı telefona kur, kontrol listesine göre dene (test reklamları açık).
3. Yayından önce veritabanı yedeği al (bağlantı adresini yalnız kendi terminalinde `MONGO_URL` olarak ver): `python3 scripts/backup_mongo.py`. Geçiş isteğe bağlı: API herkese açık kimlikleri zaten gerektiğinde ekler; toplu eklemek için `python3 scripts/migrate_v2.py` (kuru çalıştırma) → `--apply`. Geri dönüş için `--rollback --yes`.
4. `v2`'yi `main`'e birleştir → Render backend 2.0'ı yayınlar. 1.0.x kullanıcılar çalışmaya devam eder.
5. GitHub Pages: Settings → Pages → Branch `main`, klasör `/docs`. Play Console'da gizlilik ve hesap silme bağlantılarını bu sayfalarla güncelle.
6. Play'e göndermeden önce GitHub değişkeni `EXPO_PUBLIC_ADS_TEST_MODE` = `0`, yeni derleme al.
7. Play Console: veri güvenliği formunu politika metnine göre güncelle (hesap verileri, oyun içi etkileşimler, reklam kimliği, satın alma geçmişi), hedef kitle 13+.
8. app-ads.txt: geliştirici web sitesi alan adının köküne (örn. `LenstedReal.github.io` deposu) şu satır: `google.com, pub-4558868217074430, DIRECT, f08c47fec0942fa0`.

---

## 9. Lint düzeltmeleri ve "Oyunu değerlendir" (ek commit)

- CI'daki `expo lint` (React Compiler kuralları) 11 hata vermişti; bu ortamda ESLint çalıştırılamadığı için ilk gönderimde yakalanmadı. Düzeltilenler:
  - render sırasında ref'e yazma (`profile.tsx`, `app/index.tsx`) → commit sonrası güncellenir;
  - kaydırma hareketi ref'i bir fonksiyona veriyordu → dokunma olaylarıyla (`onTouchStart/Move/End`) yeniden yazıldı, eşikler aynı;
  - effect içinde doğrudan `setState` (`settings.tsx` takma ad ve reklam seçeneği, `missions.tsx` yükleniyor durumu, GL görünümü yenileme) kaldırıldı;
  - render sırasında `Date.now()` / `new Date()` (`IntroOverlay`, `LegalScreen`, liderlik tarihi) kaldırıldı;
  - Reanimated değerleri `.get()` / `.set()` ile kullanılıyor.
- **Oyunu değerlendir**: 5. oyundan sonra sonuç ekranında kısa bir soru (Değerlendir / Sonra / Bir daha sorma), en fazla 3 kez; Ayarlar → Oyun → "Oyunu değerlendir" her zaman açık. Değerlendirme karşılığında ödül verilmez (Play politikası). Play Store uygulaması yoksa web sayfası açılır.

---

## 10. Logo, mağaza görselleriyle uyum, seviyeler, fontlar (ek commit)

- **Logo**: verdiğin logo uygulama ikonu (1024), adaptive icon (Android maskesine uygun, kenarlar logonun kendi renkleriyle), açılış ekranı ve favicon olarak kullanıldı; Play için 512 px ikon `docs/store/play-icon-512.png`.
- **Oyun içi görüntü mağaza görsellerine yaklaştırıldı** (yanıltıcı görsel olmaması için):
  - İstiklal ve Galata'da sokağın sonunda **Galata Kulesi** (taş gövde, kemerli pencere halkası, balkon, kurşuni külah);
  - tramvay önü logodaki gibi (beyaz tavan, büyük ön cam, sarı kare farlar, siyah tampon, T pantograf);
  - **bloklu koşucu** (küp kafa, kutu saç ve şapka, küp eller), simit arabasında üç büyük simit;
  - low-poly yapraklı ağaçlar, beyaz glob lambalı siyah direkler, beyaz pencere çerçeveleri, katlarda balkonlar, ışıklı dükkân vitrinleri, saksılar ve bank;
  - daha mavi gökyüzü, daha temiz hava, beyaz bulutlar, daha canlı renk ayarı, daha büyük altınlar.
- **Seviyeler**: her semt bir seviye. Hedef (tek koşuda mesafe + altın) tamamlanınca sıradaki semt açılır ve oyuncu oraya geçer. Hedefler: İstiklal 600 m + 40, Galata 900 m + 70, Eminönü 1200 m + 100, Köprü 1500 m + 130, Boğaz 2000 m + 170. Her seviyede başlangıç hızı +1 m/s ve engeller daha sık. Koşu sırasında hedefe ulaşınca bildirim çıkar; sonuç ekranı hedef durumunu veya "yeni semt açıldı" yazar.
- **Görevler seviyeyle zorlaşır**: sunucu, oyuncunun açtığı semt sayısına göre günlük görev hedeflerini seviye başına %30, ödülleri de birlikte büyütür.
- **Fontlar**: Fredoka'da eksik olan İ, Ş, ş, Ğ, ğ harfleri fontun kendi nokta, kısa ve çengel işaretleriyle eklendi (OFL izin verir); önceden bu harfler başka fontla basılıyordu. Türkçe büyük harf dönüşümü düzeltildi ("GİZLİLİK"), başlık "İSTANBUL".
- **Mağaza görselleri**: Play kuralları ekran görüntülerinin oyunu doğru göstermesini ister. APK'yı test ettikten sonra mağazaya oyundan alınmış gerçek ekran görüntüleri koy.


## 11. Derleme düzeltmesi (paketleme hatası)

- `:app:packageRelease` adımı 26 dakikalık derlemenin sonunda çöktü. Derleme adımları 1.0.3 ile aynı olduğundan neden büyük olasılıkla bellek ya da disk sınırı.
- Gradle belleği 2 GB → 6 GB (Kotlin 2 GB), yalnızca ARM mimarileri (`armeabi-v7a`, `arm64-v8a`; tüm gerçek telefonlar). x86 yalnızca emülatörler ve birkaç Intel Chromebook içindir. Derleme süresi ve disk kullanımı yaklaşık yarıya iner.
- Derleme başında runner'da kullanılmayan araçlar silinerek disk açılır; hata olursa "Show the cause of a failed Gradle build" adımı nedeni, disk ve bellek durumunu yazar, `gradle-logs` olarak indirilebilir.


## 12. APK testindeki hatalar (ek commit)

- **Boş mavi ekran (3D sahne yok) — asıl hata, düzeltildi.** Son geçiş shader'ı `RRTAndODTFit` adında bir fonksiyon tanımlıyordu; three.js ekrana çizilen her ShaderMaterial'in önüne kendi ACES kodunu (aynı adla) ekler. GPU "function already has a body" diyip shader'ı derlemeyince ekranda yalnızca temizleme rengi kalıyordu. Kendi kendini test eden adım da "açık renk var" diye aldanıyordu.
  - Shader fonksiyonları `ist…` ile yeniden adlandırıldı; üç post materyali `toneMapped: false` ile oluşturuluyor (three artık hiçbir şey eklemiyor).
  - `renderer.debug.onShaderError` bağlandı: post shader'ı derlenemezse motor anında doğrudan çizime düşer.
  - Kendi kendine test artık iki pikseli (yakın sokak, uzak sokak) temizleme rengiyle karşılaştırır.
  - Doğrulama: eski ve yeni shader'lar Chromium WebGL2'de three.js'in gerçek ön ekiyle derlendi — eski: HATA, yeni: derlendi ve piksel üretti. `tests/shaders.test.ts` bu hatanın geri gelmesini engeller.
- **"Görevler için internet gerekli"** (sunucu eski sürümdeyken) → artık durum anlatılıyor: "Günlük görevler sunucu güncellemesi yayına girince açılacak; koşular, skorlar, sıralama ve arkadaşlar çalışıyor." Gerçek çevrimdışıysa "Tekrar dene" düğmesi.
- **Hesap kartı**: "Sunucu güncellemesi bekleniyor" + açıklama; taşıma kodu ve hesap silme satırlarında doğru metin (internet yok ≠ sunucu eski).
- **Abonelik fiyatı sonsuza kadar "yükleniyor"** → 15 sn sonra ya da Play teklifi yoksa "Aylık üyelik / Abone ol" + "Google Play'den yüklenince satın alınabilir" açıklaması. Fiyat yalnızca Play'den yüklenen kurulumda gelir (RevenueCat → Google Play ürünü); sideload APK'da gelmez, bu normaldir.
- Menü ve giriş başlığında "İ" noktasının kesilmesi: satır yüksekliği ve üst boşluk artırıldı.
- Varsayılan takma ad "Koşucu####".
- **Veri tabanı**: MongoDB çalışıyor (dünya sıralaması ve hesap kaydı Render'daki sunucudan geliyor). Görevler/taşıma kodu/hesap silme çalışmıyordu çünkü Render hâlâ `main` dalındaki 1.0.x sunucusunu çalıştırıyor; `v2` `main`'e birleşince Render 2.0 sunucusunu kurar ve bunlar açılır. Render ortam değişkenleri (`MONGO_URL`, `DB_NAME`) aynı; GitHub tarafında bir şey gerekmez.
- Geri alma: `git revert <bu commit>`.


## 13. Tek takma ad, hesap silme akışı, hukuki metinler (ek commit)

- **Takma adlar artık tek**: sunucu her adı katlanmış bir anahtara indirir (büyük/küçük harf, Türkçe harfler, boşluk ve benzer yazımlar aynı sayılır: "Boğaz Kaplanı" = "BOGAZ KAPLANI"). Alınmış bir ad yeni hesapta veya ad değiştirmede **409 "Bu takma ad alınmış"** ile reddedilir; hesap silinince ad serbest kalır. `players.nickname_key` için tekil (sparse) indeks; eski oyuncular anahtarı ilk ad değişikliğinde alır, mevcut veriye dokunulmaz. Oyun 409'da "Bu takma ad başka bir oyuncuda" der; ilk açılışta rastgele ad çakışırsa yeni bir rastgele adla tekrar dener. 1.0.x sunucuda ad artık önce sunucuya sorulur, sonra telefonda kaydedilir.
- **Hesap silme**: silme sunucuda başarılıysa yerel temizlik hataları artık "silinemedi" mesajına dönüşmez; hata mesajları gerçeği söyler (sunucuya ulaşılamadı / sunucu reddetti, hiçbir şey silinmedi). Silmeden sonra ayarlar kapanır, **"Hesabın silindi"** ekranı yeni oyuncu adını gösterir ve "Yeni oyuncu olarak başla" (ya da geri tuşu) telefonu yepyeni bir hesapla sıfırdan başlatır. Değerlendirme hatırlatıcısı dahil kişisel oyun verileri telefondan da silinir.
- **Gizlilik politikası**: takma ad, skor ve sıranın herkese açık olduğu (sıralama, arkadaş listesi, şikâyetler), takma ada kişisel bilgi yazılmaması gerektiği, adların tek ve denetimli olduğu açıkça yazıldı.
- **Lisanslar sayfasına "Markalar ve isimler"** bölümü: Google Play/Android/AdMob (Google LLC), RevenueCat, Render, MongoDB Atlas marka bildirimleri; semt adlarının kamuya açık yer adları olduğu; tramvay/otobüs/vapur/binaların stilize hayali tasarımlar olduğu ve İBB, İETT, Metro İstanbul, Şehir Hatları ile bağlantı bulunmadığı; NCS sanatçı adlarının zorunlu kaynak göstermesi olduğu.
- Kullanılmayan eski metinler kaldırıldı (vapur jetonu ile semt açma: artık semtler hedefle açılıyor).
- Testler: `test_nickname_is_unique` (API), `test_nickname_key_folds_spelling_families` (birim), çevrimdışı senaryo koşucusu 409 kontrolleri.
- Geri alma: `git revert <bu commit>`; indeks sparse olduğundan eski sunucu da aynı veriyle çalışır.


## 14. Geliştirici adı, dünya sıralamasını sıfırlama (ek commit)

- **Adını geri alamamanın nedeni**: küfür/taklit filtresi "lensted" ve "lenstedreal" adlarını herkese kapatıyor; hesabını silip yeniden açınca kendi adın da sana kapalı kaldı. Çözüm, cihaz kimliği ya da oturum kimliği değil: zaten sende olan **arkadaş kodu**. Render'da `RESERVED_NICKNAMES=LenstedReal=ARKADAŞKODUN` tanımlanınca "LenstedReal" ve onunla başlayan her ad (LenstedReal2, lenstedreal tr…) herkese kapalı, yalnızca o arkadaş koduna açık olur. Yeni veri toplanmadığı için gizlilik metnine ek gerekmez; kullanım koşullarına "geliştirici adı ayrılmıştır" satırı eklendi.
- **Dünya oyuncularını yenileme**: `ADMIN_SECRET` tanımlanınca `/api/v2/admin` açılır (`X-Admin-Secret` başlığı, dakikada 30 istek, yanlış gizli anahtar 401, tanımsızken 404 — oyun istemcisi bu yolu hiç kullanmaz).
  - `GET /api/v2/admin/players` — oyuncu listesi (ad, arkadaş kodu, skor).
  - `POST /api/v2/admin/reset-world {"keep":["KOD1"],"dry_run":true}` — tutulacak arkadaş kodları dışındaki **tüm** hesapları önce `archive` koleksiyonuna kopyalar (oyuncu + arkadaşlık, koşu, kayıt, görev, oturum… hepsi), sonra siler ve adlarını serbest bırakır. `dry_run:true` yalnızca ne olacağını gösterir.
  - `POST /api/v2/admin/delete-players {"nicknames":["LenstedReal"],"friend_codes":[],"dry_run":true}` — **yalnızca** adı geçen hesapları (büyük/küçük harf ve Türkçe harf farkı sayılmaz) ya da arkadaş kodlarını yedekleyip siler; diğer oyunculara dokunmaz. Üretimde kullanılacak olan budur.
  - `POST /api/v2/admin/restore-world {"archive_id":"…"}` — iki silme türünü de geri alır.
  - Kullanım koşullarına "test dönemi hesapları yedeklenerek sıfırlanabilir" satırı eklendi.
- Testler: `test_reserved_nickname_and_admin_reset` (gerçek Mongo, CI), birim testleri, çevrimdışı senaryo `admin_suite`.
- Geri alma: `git revert <bu commit>`; env değişkenleri tanımsızken davranış öncekiyle aynı.


## 15. Sürüm 2.0.1 (6): özgün müzikler, NCS tamamen çıktı (ek commit)

| | |
|---|---|
| Sürüm | **2.0.1**, versionCode **6** (önceki: 2.0.0 / 5) |
| Neden | NCS parçaları oyunlarda ticari kullanım için ayrı (ücretli) lisans istiyor; YouTube tanıtımlarında da telif riski vardı |

- **Beş NCS parçası ve dosyaları silindi** (Invincible, Fearless pt. II, Sky High, Mortals, Royalty; `frontend/assets/audio/music/` içindeki eski mp3'ler repodan çıktı). Oyun paketi ~18 MB küçüldü (müzik 33 MB → 15 MB).
- **Beş özgün LenstedReal parçası eklendi** (192 kbps MP3, 44,1 kHz stereo), Ayarlar'da Türkçe/İngilizce ad ve alt satırla:

  | Dosya | TR | EN |
  |---|---|---|
  | `istiklal_kosusu.mp3` | İstiklal Koşusu — LenstedReal feat. Kırmızı Tramvay | Istiklal Run — LenstedReal feat. Red Tram |
  | `galata_ruzgari.mp3` | Galata Rüzgârı — LenstedReal & Galata Kulesi | Galata Breeze — LenstedReal & Galata Tower |
  | `bogaz_isiklari.mp3` | Boğaz Işıkları — LenstedReal feat. Boğaz Martıları | Bosphorus Lights — LenstedReal feat. Bosphorus Gulls |
  | `sirkeci_ekspres.mp3` | Sirkeci Ekspres — LenstedReal x Sirkeci Garı | Sirkeci Express — LenstedReal x Sirkeci Station |
  | `ortakoy_gecesi.mp3` | Ortaköy Gecesi — LenstedReal feat. Ortaköy Simitçisi | Ortaköy Nights — LenstedReal feat. Ortaköy Simit Seller |

  Varsayılan parça **İstiklal Koşusu**. Koşu sırasında döngü (2,2 sn çapraz geçiş) ve parça değiştirme kuralları (ilk değişim ücretsiz, sonrası reklamla; abonelikte sınırsız) **aynen** kaldı.
- **Eski kayıt**: telefonda 2.0.0'ın parça kimliği (ör. `invincible`) kayıtlıysa oyun hata vermeden varsayılan parçaya geçer (`knownTrack`).
- **Ayarlar**: "Müzik bilgileri: NoCopyrightSounds (ncs.io) ›" satırı ve lisanslar sayfasına giden bağlantısı kaldırıldı; yerine bağlantısız düz yazı: TR **"Tüm müzikler: LenstedReal"**, EN **"All music by LenstedReal"**.
- **Lisanslar metni** (oyun içi `legal.json` + web `docs/licenses.html`): Müzik bölümü "LenstedReal'in özgün eserleri, tüm haklar LenstedReal'de, üçüncü taraf kütüphane yok, tanıtım videolarında da yalnızca bu müzikler" olarak yeniden yazıldı; "Markalar ve isimler"deki NCS atıf cümlesi, süs adların (Kırmızı Tramvay, Galata Kulesi…) gerçek bir sanatçıyı ifade etmediği cümlesiyle değişti. Lisanslar sayfasının tarihi 5 Kasım 2026; **gizlilik, kullanım koşulları ve hesap silme metinlerine dokunulmadı** (tarihleri 4 Kasım 2026 kaldı; her belgenin artık kendi tarihi var).
- Kodda, metinlerde ve web sayfalarında NCS, ncs.io veya eski sanatçı adı kalmadı (tarama ile doğrulandı).
- Testler: `tsc`, `expo lint`, `node --test` (i18n anahtar eşitliği, yasal metin yapısı dahil).
- Geri alma: `git revert <bu commit>` eski mp3'leri ve metinleri geri getirir.

---

## 16. Sürüm 2.0.2 (7): Google Play üretim derlemesi

| | |
|---|---|
| Sürüm | **2.0.2**, versionCode **7** (önceki: 2.0.1 / 6) |
| Neden | 7 Kasım 2026'da Play üretim erişimi verildi. Üretime giden derleme gerçek reklam birimleriyle ve test modu kapalı alınacağı için yeni bir sürüm kodu gerekiyor |

- Oyun kodunda değişiklik yok; yalnızca sürüm numarası ve sürüm kodu arttı (`frontend/app.json`, `package.json`, `profile.tsx` yedek sürüm metni, README).
- **İş akışı (`android-apk.yml`) artık üretim derlemesini kendisi seçiyor.** Dal push'u → test derlemesi (Google test reklamları). `vX.Y.Z` etiketi push'u ya da "Run workflow → production" → üretim derlemesi: gerçek AdMob birimleri, test modu kapalı. Etiket `app.json` sürümüyle eşleşmezse derleme durur. Artefakt adları `…-test` / `…-production`. Üretim derlemesinde CI ayrıca AAB'nin içindeki JS paketini açıp iki gerçek birim kimliğinin derlendiğini doğrular; bulunmazsa ya da kimlik Google test birimiyse derleme hata verir.
- Gerçek reklam birimi kimlikleri (`…/6275899119` geçiş, `…/8456084754` ödüllü) iş akışında varsayılan olarak yazılı; bunlar her APK'nın içinde zaten görünen açık kimliklerdir, gizli değildir. Aynı adlı GitHub değişkeni tanımlıysa o kullanılır. `EXPO_PUBLIC_ADS_TEST_MODE` = `0` değişkeni de hâlâ üretimi zorlar, ama artık gerekmez.
- Sunucu adresi ve RevenueCat açık anahtarı eskisi gibi GitHub değişkenlerinden gelir; imza anahtarları secret'larda kalır. Repoya hiçbir gizli değer yazılmadı.
- Yayın sırası §8'deki gibi; ek olarak AdMob'da GDPR mesajı, Play'de abonelik ürününün etkinleştirilmesi ve `app-ads.txt` (bkz. §8 madde 8). Üretim derlemesi için Termux: `git tag v2.0.2 && git push origin main v2.0.2`.
- **Sunucu testi düzeltildi** (`backend/tests/api/test_legacy_contract.py`): `test_friend_code_collision_is_retried` aynı takma adla beş oyuncu açmaya çalışıyordu; takma adlar 2.0'dan beri benzersiz olduğu için ikincisi bilerek 409 alıyordu ve test 4 Kasım'dan beri kırmızıydı. Sunucu kodunda hata yoktu. Test artık her oyuncuya ayrı ad veriyor ve arkadaş kodu çakışmasını gerçekten üretiyor (ilk çekilen kod silinmiş bir oyuncununkiyle aynı); sunucunun yeni kod çekip oyuncuyu açtığını doğruluyor. Alınmış adın 409 aldığı ayrı bir testte.
- **Geliştirici sitesi**: `https://lenstedreal.github.io` (ayrı depo `LenstedReal.github.io`): tanıtım sayfası ve AdMob için kökte `app-ads.txt`. Play'deki web sitesi alanı bu adres. Oyunun hukuk sayfaları bu depoda (`docs/`) kalıyor.
- **Kayıp hesap kurtarma (yönetici)**: `POST /api/v2/admin/transfer-code` (yalnız `ADMIN_SECRET` tanımlıyken, `X-Admin-Secret` başlığıyla). Oyun silinip yeniden kurulduğunda ya da telefon kaybolduğunda eski cihaz aktarma kodu üretemez; bu uç, oyuncuyu arkadaş koduyla ya da takma adıyla bulup 24 saat geçerli, tek kullanımlık bir aktarma kodu üretir. Kod oyunda Ayarlar → Hesap aktarma → "Kodu gir" ile girilir; takma ad, skorlar, arkadaşlar ve bulut kayıt yeni kuruluma geçer. Hiçbir veri silinmez ya da değişmez. Örnek: `curl -X POST https://istanbulstreetrunner-api.onrender.com/api/v2/admin/transfer-code -H "X-Admin-Secret: $ADMIN_SECRET" -H "Content-Type: application/json" -d '{"nickname":"Takma Ad"}'`.
- **Bilerek yapılmayan**: Play'in "DEX kodu optimizasyonu" uyarısı (R8 küçültme) Şubat 2027'ye kadar süre veriyor; cihazda test etmeden açmak reklam/abonelik kütüphanelerini bozabileceği için ayrı bir sürüme bırakıldı.

---

## 17. Sürüm 2.0.3 (8): kalıcı kurtarma kodu

| | |
|---|---|
| Sürüm | **2.0.3**, versionCode **8** (önceki: 2.0.2 / 7) |
| Neden | Oyunu silen oyuncu hesabını kaybediyordu: hesap telefondaki oturum anahtarına bağlıydı, aktarma kodu ise eski telefonda üretilip 24 saat içinde kullanılmalıydı. Geliştiricinin kendi hesabı bu yüzden kayboldu ve yönetici aracıyla (§16) geri getirildi. Aynı şey oyuncuların başına gelmesin diye kalıcı bir kurtarma yolu eklendi. |

- **Kurtarma kodu**: her çevrimiçi hesap için 16 karakterlik (80 bit), süresi dolmayan kod (`XXXX-XXXX-XXXX-XXXX`). Sunucuda yalnızca SHA-256 özeti tutulur (`recovery_codes`); telefonda güvenli depoda (SecureStore) durur, Android yedeğine girmez. Kod birden çok kez kullanılabilir; "Yeni kod oluştur" eskisini geçersiz kılar. Hesap silinince kod da silinir (oyun içi silme, yönetici silme ve arşivi, `admin_tools.py`).
- **Sunucu uçları**: `GET/POST /api/v2/me/recovery-code`, `POST /api/v2/auth/recover`; `meta.features.recovery`. Hız sınırı: kod üretme 5/saat/oyuncu, kodla giriş 10/saat/IP. Eski sürüm (2.0.2) bu uçları kullanmaz, etkilenmez.
- **Hatırlatma**: 2. koşudan sonra sonuç ekranında "Hesabını güvene al" kartı: kod, Paylaş, Not ettim, Sonra hatırlat. "Sonra" 5 koşu sonra yeniden sorar, üçüncü "Sonra"dan sonra 20 koşuda bir. "Not ettim" denince o hesap için bir daha sormaz. Kart çıktığında "Oyunu değerlendir" sorusu, kart cevaplansa bile, sonraki sonuç ekranına kalır.
- **Ayarlar → Hesap**: kurtarma kodu kartı (kod, Paylaş, Not ettim, Yeni kod oluştur). Kod başka telefonda oluşturulduysa burada gösterilemez (sunucuda yalnızca özeti var); bu durumda açıklama ve yenileme seçeneği çıkar.
- **Kodu gir**: Ayarlar'daki alan, "Hesap başka cihazda" ekranı ve yeni kurulumda ana menüdeki "Daha önce oynadın mı? Hesabını geri al" bağlantısı hem 12 karakterlik aktarma kodunu hem 16 karakterlik kurtarma kodunu kabul eder; yazarken kendiliğinden `XXXX-` biçimine girer. Bu telefonda o ana kadar toplananlar hesaba eklenir (bulut kaydı birleştirmesi, değişmedi).
- **Yapıştırılan mesaj**: Paylaş düğmesinin gönderdiği mesaj (ya da "kod: abcd efgh …" gibi bir not) bütünüyle yapıştırılınca alan içindeki kodu bulur; kelimeler kod sanılmaz (kod harflerinde 0, 1, I, O yok). Yapıştırılan metni 19 karakterde kesen sınır kaldırıldı; tam kodun ardından yazılan fazlalık yalnızca kesilir.
- **Koşu altınları hesapla birlikte geri gelir**: koşularda kazanılan altın yalnızca telefonda tutuluyordu (bulut kaydında yalnızca harcanan ve bonus altın var). Kodla geri gelen yeni kurulum 0 altınla başlıyor, üstelik daha önce harcadığı kadar borçlu kalıyordu. Artık her girişte koşu altını = telefondaki ile sunucudaki `total_coins` değerinin büyüğü. Yönetici koduyla geri gelen hesaplar da (geliştiricininki dahil) 2.0.3'e güncellenince altınlarını geri alır.
- **Gizlilik politikası ve hesap silme sayfası** kurtarma koduna göre güncellendi (7 Kasım 2026); `docs/` yeniden üretildi.
- **Testler**: sunucu API testi (üretme, yalnız özet saklama, iki kez kullanma, aktarma kodundan ayrı olması, yenileme, hesapla birlikte silinme), sunucu birim testi (kod biçimi), oyun birim testleri `tests/recovery.test.ts` (kod türü, biçim, paylaşılan mesajdan kodu bulma, telefondaki kaydın hesaba bağlı olması, hatırlatma kuralları) ve `tests/progress.test.ts` (yeni kurulumda altın bakiyesi). Bu ortamda sunucu API testleri çalıştırılamadı (MongoDB ve Python paketleri yok); GitHub Actions'taki "Backend tests" çalıştırır. Oyun tarafı: `tsc`, lint ve 43 birim testi geçti. Gerçek cihazda denenmedi.

---

## 18. Sürüm 2.0.4 (9): Play için yeni sürüm kodu

| | |
|---|---|
| Sürüm | **2.0.4**, versionCode **9** (önceki: 2.0.3 / 8) |
| Neden | Dahili test sürümü oluşturulurken Play "8 sürüm kodu daha önce kullanıldı" dedi: 8 numaralı bir paket Play'e daha önce yüklenmişti ve bir sürüm kodu yeniden kullanılamaz. İçerik 2.0.3 ile aynı; yeni sürüm kodu ve iki metin değişikliği. |

- **"Bulut" ifadesi**: Oyuncu hesabının nerede durduğunu iki yerde de görür (İngilizcesi de değişti):
  - Kurtarma kartı: "Hesabın bulutta saklı: oyunu silersen ya da telefon değiştirirsen bu kodla geri gelir."
  - Ayarlar → Kurtarma kodu: "Hesabın bulutta saklı ve bu kodun süresi dolmaz. …"
- **Play sürüm notu (tr-TR)**, 485 karakter (satır sonları ikişer sayılsa bile 499; sınır 500):

  ```
  İstanbul Street Runner yayında!

  Yenilikler:
  • Hesabın bulutta güvende: kurtarma koduyla oyunu silsen de geri gelir
  • Altınların da geri gelir
  • Kodunu not etmen için hatırlatma
  • Kodu kopyalayıp yapıştırman yeterli
  • Reklamsız deneyim aboneliği

  Oyunda neler var:
  • Yeni grafik motoru: 5 kalite seviyesi, 30/60 FPS
  • Galata Kulesi, tramvay ve martılarla İstanbul
  • Uçan Halı, Martı Kanadı ve 13 yeni engel
  • Oyuna özel, özgün müzikler
  • Bulut kayıt, arkadaşlar, hile korumalı sıralama
  ```
- **Üretim derlemesi**: `v2.0.4` etiketi → `istanbulstreetrunner-aab-production`.
- **Abonelik altyapısı (panel ayarları, kod değişmedi)**: Play'de `premium_monthly` / `aylik` temel planı etkin; RevenueCat'te ürün içe aktarıldı, `premium` yetkisine bağlandı, `default` teklifinin Monthly paketine eklendi; Google anlık bildirimleri (`Play-Store-Notifications`) bağlandı; Render'a `REVENUECAT_SECRET_KEY` (V1) eklendi.
- **Testler**: `tsc`, lint ve 43 birim testi geçti. Gerçek cihazda denenmedi.

## 19. Sürüm 2.0.5 (10): tek kod, abonelik durumu, reklam yeniden deneme

| | |
|---|---|
| Sürüm | **2.0.5**, versionCode **10** (önceki: 2.0.4 / 9) |
| Neden | 2.0.4 dahili testinde (gerçek telefon, Play'den kurulum) üç şey göze battı: Ayarlar'da hem "süresi dolmaz" diyen kurtarma kodu hem "24 saat geçerli" diyen aktarma kodu vardı; Google Play'de iptal edilen abonelik oyunda hâlâ "Üyelik aktif" görünüyordu ve ne zaman biteceği belli değildi; "Reklam izle" düğmesine basınca reklam gelmeyince oyun sessiz kalıyordu. |

- **Tek kod**: Ayarlar → Hesap'ta artık yalnız kurtarma kodu var; "Hesap aktarma / Aktarma kodu oluştur" bölümü kaldırıldı. Yeni telefona geçerken de kurtarma kodu girilir ("Hesabını geri al" başlığı ve "Kodu gir"). "Hesap başka bir cihazda" ekranı ve ana menüdeki "Hesabını geri al" metni de yalnız kurtarma kodunu anlatır. Sunucu değişmedi: yönetici aracının ürettiği 12 karakterlik aktarma kodu (§16) aynı alanda çalışmaya devam eder; yalnız oyuncuya artık anlatılmıyor.
- **Abonelik durumu**: "Üyelik aktif" satırının altında mağazadan okunan tarih: "Sonraki yenileme: 7 Kasım 21:29" ya da, Google Play'de iptal edildiyse, turuncu "İptal edildi, yenilenmeyecek. Bitiş: 7 Kasım 21:34". İptal zaten dönem sonunda geçerli olur (Google kuralı); şimdi oyun bunu söylüyor. Google Play'den oyuna dönünce (uygulama öne gelince) durum önbellek atlanarak yeniden okunur; satın alma ve geri yükleme de satırı günceller. `src/premium.ts` (saf, test edilir) + `dateTime()` (`src/i18n`).
- **Reklam yeniden deneme** (`src/ads/ads.native.ts`): açılışta rıza/SDK başlatması başarısız olduysa (internet yok, rıza bilgisi alınamadı) reklam artık bir sonraki istekte yeniden başlatılır; eskiden oyun yeniden açılana kadar reklam hiç gelmiyordu. "Reklam izle" basıldığında SDK gerekirse o anda başlatılır. Oyun sonunda geçiş reklamı yüklü değilse (doldurulamadı) bir sonraki oyun sonu için yeniden istenir. Devam ekranı reklam gelmezse artık "Şu an reklam yok. Anahtar kullan ya da tekrar dene." der; anahtar gitmez.
- **Değişmeyen davranış**: Bu derleme gerçek AdMob reklam birimlerini kullanır. Reklamın gelmemesinin asıl sebebi kodda değil, AdMob tarafında olabilir: uygulama henüz mağazaya bağlanmadığından doldurma düşük; AdMob'a eklenen test cihazının etkili olması 1 saate (bazen 24 saate) kadar sürer. Cihaz günlüğü bu ortamdan okunamadı.
- **Testler**: `tests/premium.test.ts` (yenileme/iptal durumu, tarih biçimi). `tsc`, lint ve 47 birim testi geçti. Gerçek cihazda denenmedi.

## 20. Sürüm 2.0.6 (11): iPhone 17 Pro Max yarışması

| | |
|---|---|
| Sürüm | **2.0.6**, versionCode **11** |
| Neden | Yayın sözü: oyun 100.000 oyuncuya ulaşırsa yarışma sıralamasının birincisine iPhone 17 Pro Max. Söz oyunun içinde görünür olmalı: hedefe ne kadar kaldığı, ne zaman başladığı, kimin önde olduğu. |

- **Sıralama ekranı → Dünya sekmesinin üstünde yarışma kartı**: altın çerçeveli telefon çizimi (markasız, kupa ve "1." ile), yeşil ilerleme çizgisi, "12.345 / 100.000 oyuncu", durum satırı ve iki bağlantı: "Yarışma sıralaması" ve "Kurallar". Yeni **Yarışma** sekmesi yarışma sıralamasını listeler (`src/components/ContestCard.tsx`, `app/leaderboard.tsx`).
- **Yarışma sıralaması = devamsız koşular.** Anahtar satın alınabildiği için (abonelik 50 anahtar verir) ödül sıralaması yalnız devam hakkı kullanılmadan biten koşuların en iyi skoruna bakar; böylece parayla avantaj alınmaz ve Google Play'in "para karşılığı ödül" kuralına yaklaşılmaz. Sunucu her kabul edilen koşuda `revives == 0` ise `players.clean_score` / `clean_at` günceller (`services.record_score`). Genel "Dünya" sıralaması değişmedi.
- **Sunucu**: `GET /api/v2/contest` (herkese açık; token varsa kendi satırı da gelir): hedef, sayı, birim, aşama (`before` / `live` / `ended`), bitiş tarihi, ilk 50. Sayı = silinmemiş hesap sayısı (1 dakika önbellek). Yönetici: `GET/POST /api/v2/admin/contest` ile hedef, resmi Play indirme sayısı (`count_override`), bitiş tarihi (`ends_at`) ve `enabled`; `settings` koleksiyonunda `_id: "contest"`. Yeni dizin `players (clean_score, clean_at)`.
- **Aşama kuralı**: hedefe ulaşılınca `live` (bitiş tarihi duyurulmamışsa kart "bitiş tarihi yakında duyurulacak" der); yönetici `ends_at` verince kart tarihi gösterir; tarih geçince `ended`.
- **Kurallar sayfası** `docs/yarisma.html` (TR + EN): ücretsiz katılım, beceri yarışması (çekiliş değil), devamsız koşu kuralı, 14 gün önceden bitiş duyurusu, hile = diskalifiye, 18 yaş altı için veli, Apple ve Google'ın tarafı olmadığı, teslimat. Oyundaki "Kurallar" bağlantısı buraya gider.
- **Yönetici kullanımı** (yayın sonrası): hedefe ulaşınca `POST /api/v2/admin/contest {"ends_at": "2027-02-01T18:00:00+03:00"}`; resmi Play sayısını göstermek için `{"count_override": 123456}`; yarışmayı gizlemek için `{"enabled": false}`.
- **Testler**: `tests/contest.test.ts` (ilerleme ve aşama okuma), `backend/tests/unit/test_contest.py` (aşama kuralı), `backend/tests/api/test_v2.py` (devamsız sıralama, yönetici kontrolleri; CI'da gerçek MongoDB ile). Ön yüz: tsc, lint, 51 birim testi geçti. Sunucu testleri yalnız CI'da koşar. Gerçek cihazda denenmedi.

## 21. Sürüm 2.0.7 (12): kazanan paneli

| | |
|---|---|
| Sürüm | **2.0.7**, versionCode **12** |
| Neden | Yarışma bitince kazananın kendini kanıtlaması gerekir; takma adı gören herkes "benim" diyebilir. Adres oyunda toplanmaz (KVKK, Veri güvenliği formu değişmez), kanıt oyundan gelir. |

- **Bitiş anı donar**: duyurulan bitiş tarihi geçince sunucu devamsız koşuları yarışma sıralamasına almayı bırakır (`services.contest_accepts_runs`, 10 saniye önbellek); Dünya sıralaması normal işler.
- **Kazanan bir kez belirlenir**: bitişten sonraki ilk `/api/v2/contest` isteğinde devamsız sıralamanın birincisi `settings.contest.winner` olarak kaydedilir; eşzamanlı istekler tek karar görür (`decide_contest_winner`). Kayıt: oyuncu, takma ad, skor, 8 karakterlik **talep kodu**, karar zamanı.
- **Yalnız kazananın oyununda**: "Tebrikler, kazandın! 🎉" kartı, talep kodu ve **"Bize yaz"** düğmesi. Düğme e-posta uygulamasını konu ve gövde hazır olarak açar (`claimMailto`): takma ad, talep kodu, boş "Ad Soyad / Teslimat adresi / Telefon" satırları. Herkes "Kazanan: … (… puan)" görür. Kod başkasının isteğinde hiç dönmez (`claim_code` yalnız `is_me` için dolu).
- **Yönetici**: `GET /api/v2/admin/contest` kazananı ve talep kodunu gösterir (gelen e-postayla karşılaştır). `POST {"clear_winner": true}` kararı siler (diskalifiye); bir sonraki istek yeniden karar verir. `clear_ends_at` de kararı siler.
- **Kurallar sayfası §8** talep kodu akışına göre güncellendi (TR + EN).
- **Testler**: `backend/tests/api/test_v2.py` kazanan senaryosu (tek karar, kod yalnız kazanana, bitişten sonraki koşu sayılmaz, diskalifiye yolu); karar mantığı sahte veritabanıyla yerelde de koştu. `tests/contest.test.ts` e-posta bağlantısı. Ön yüz: tsc, lint, 52 test geçti. Web derlemesiyle ekran doğrulandı; gerçek cihazda denenmedi.

## 22. Sürüm 2.0.9 (13): yarışma bitince kendiliğinden kaybolur; yönetici inceleme verisi

| | |
|---|---|
| Sürüm | **2.0.9**, versionCode **13** (2.0.8 atlandı; Play için yalnız kodun artması önemli) |
| Neden | Bitiş tarihi geçince oyun 2.0.5'teki görünümüne dönmeli: kart ve Yarışma sekmesi kalkar. Kazananın kanıtı yine oyundan gelir ama yalnız onun ekranında ve sınırlı süre. Yönetici, ödülü vermeden önce kazananın koşularını incelemeli. |

- **Kendiliğinden kaybolma** (`src/contest.ts: contestVisible`): `phase == "ended"` olunca kart ve sekme herkes için gizlenir; yalnız kazanan 30 gün boyunca küçük "Tebrikler, kazandın!" panelini (talep kodu + Bize yaz) görür. Veri yüklenmeden önce sekme görünür kalır ki olağan durumda titremesin. "Kazanan: …" satırı kaldırıldı (duyuru sosyal medyadan). Gizli sekmede kalan oyuncu Dünya'ya düşer (durum yerine türetilmiş `tab`).
- **Site**: `docs/yarisma.html` sayfa açılınca sunucuya sorar; yarışma bittiyse ya da kapalıysa üstte "Yarışma sona erdi" şeridi çıkar, kurallar kayıt olarak kalır. Bunun için sunucu CORS listesine `https://lenstedreal.github.io` eklendi (`config.DEFAULT_ORIGINS`). Sunucu uyuyorsa sayfa sessizce normal görünür.
- **Yönetici inceleme verisi**: `GET /api/v2/admin/contest` artık kazananın hesap tarihini, koşu sayısını, hile bayraklarını ve son 30 koşusunu (skor, mesafe, süre, devam, semt, kabul/ret nedenleri, istemci sürümü) verir. Talep kodu e-postayla karşılaştırılır; koşular makul değilse `clear_winner` ile diskalifiye edilir.
- **Kurallar sayfası**: §9 Vergi (veraset ve intikal vergisini düzenleyici öder), §10 KVKK aydınlatma (e-postayla gelen ad/adres/telefon yalnız teslimat ve vergi beyanı için, 1 yıl içinde silinir), §11 Genel (bitince ekran kalkar, sayfa kayıt olarak kalır).
- **Hukuki not (kod dışı)**: Karşılığı Nakit Olmayan Piyangolar ve Çekilişler Hakkında Yönetmelik m. 2/ç, beceri yarışmalarını yalnız "ücretsiz **ve** bir mal/hizmetin pazarlama veya satışı amacına yönelik olmaması" hâlinde kapsam dışı tutar. 100.000 oyuncu hedefine bağlı bir ödül pazarlama amacı taşıdığından Milli Piyango İdaresi izni gerekebilir; duyurudan önce MPİ'ye ya da bir avukata sorulmalı. Ödül için 2026'da 66.935 TL istisnayı aşan kısım veraset ve intikal vergisine tabidir ve düzenleyici tarafından beyan edilir. Oyun tarafı buna hazır: `{"enabled": false}` ile yarışma tamamen gizlenir, izin alınınca açılır.
- **DEX kod optimizasyonu (R8)**: Play Console'un önerisi. `plugins/withAndroidR8.js` Expo şablonunun kendi bayrağıyla (`android.enableMinifyInReleaseBuilds=true`) sürüm derlemesini R8'den geçirir; kaynak küçültme kapalı (`enableShrinkResourcesInReleaseBuilds=false`). Hiçbir şey bozulmasın diye oyunun konuştuğu her kütüphane olduğu gibi tutulur: RevenueCat, Google Mobile Ads + UMP, Expo modülleri, reklam/klavye/depolama/ikon modülleri, Hermes, JSI ve React köprüsü (`-keep`), ayrıca eksik isteğe bağlı sınıflar için `-dontwarn`. Yerel prebuild ile doğrulandı: `gradle.properties` bayrakları ve `app/proguard-rules.pro` ekleri yerinde. CI artık `mapping.txt` dosyasını da `istanbulstreetrunner-mapping-production` olarak saklar; Play'e yükle (App bundle explorer → Downloads → Mapping file) ki çökme raporları okunabilsin. Gradle burada çalışmadığı için R8'in kendisi CI'da denenecek; derleme kırmızı olursa plugin satırı `app.json`'dan kaldırılarak eski hale dönülür.
- **Kazananın arkadaş kodu**: yönetici çıktısında `friend_code` var; `scripts/admin_tools.py --code` ile aynı hesap anında bulunur, binlerce oyuncu arasında aramak gerekmez.
- **Depo temizliği**: `backend/requirements.txt` (Emergent döneminden kalan, boto3/pandas/jwt gibi kullanılmayan 28 paket; Render `requirements-api.txt`, CI `requirements-dev.txt` kullanır) ve `backend/tests/legacy_remote/` (yalnız `LEGACY_API_URL` verilince çalışan, 1.0.x sunucusuna karşı eski uçtan uca testler; hiç çalıştırılmıyordu) silindi. Diğer her şey (betikler, belgeler, etiketler v2.0.2–v2.0.6) yerinde.
- **Testler**: `tests/contest.test.ts` görünürlük kuralı (53 test geçti); `backend/tests/api/test_v2.py` inceleme verisi. tsc ve lint temiz. Gerçek cihazda denenmedi.

## 23. Sürüm 2.1.0 (14): Google Play Aile Politikası (karma kitle, 3+)

| | |
|---|---|
| Sürüm | **2.1.0**, versionCode **14** |
| Neden | Oyun 3 yaş ve üzeri herkes için; Play Console'da hedef kitleye 13 yaş altı da seçili kalıyor (Aile Politikası). Karma kitle için Google'ın şartları: tarafsız yaş ekranı, çocuklara yalnız Aile Politikası'na uyan reklam SDK'sı, kişiselleştirilmemiş reklam ve reklam kimliği gönderilmemesi, gizlilik politikasında çocuk verilerinin açıklanması. |

- **Tarafsız yaş ekranı** (`src/components/game/AgeGate.tsx`, `src/age.ts`, `src/age-logic.ts`): açılış ekranından sonra bir kez "Doğum yılın" sorulur. Bu yıldan 100 yıl geriye her yıl listelenir, hiçbiri önceden seçili değildir, hangi cevabın neyi açtığı söylenmez. Yalnız ay/gün sorulmadığı için yaş küçük tarafa yuvarlanır (2013 doğumlu 2026'da 12 sayılır). Doğum yılı saklanmaz; yalnız grup (`child` < 13, `teen` 13–17, `adult` 18+) telefonda `age_group` anahtarında tutulur, sunucuya gitmez, ekran bir daha çıkmaz. Ana menü, yarış başlatma ve reklamlar bu cevap gelene kadar beklemede.
- **Reklamlar** (`src/ads/ads.native.ts`): cevap gelmeden hiçbir reklam isteği gitmez (`initialize` yaş bilinmeden `false`). `setRequestConfiguration`: çocuk → `tagForChildDirectedTreatment` + `tagForUnderAgeOfConsent` + içerik sınırı **G**; genç → `tagForUnderAgeOfConsent` + **T**; yetişkin → **MA** (önceki gibi). Onay akışı da `tagForUnderAgeOfConsent` ile çağrılır. Google'a göre bu işaretli isteklerde reklam kimliği gönderilmez (GMA SDK 20.6+). AdMob, Aile Politikası'na uyduğunu beyan etmiş bir SDK.
- **Yarışma 13+**: 13 yaş altı Yarışma kartını ve sekmesini görmez, yarışma verisi de istenmez (`contestAllowed`). Kurallar §6 güncellendi: yaş doğrulaması, 13 altı diskalifiye, 18 altına veli yazılı onayı.
- **Takma ad**: 13 yaş altı takma adını değiştiremez (Ayarlar'da sabit gösterilir); oyunun verdiği rastgele ad kalır, böylece çocuğun yazdığı hiçbir şey başkalarına görünmez.
- **Gizlilik politikası ve koşullar** (`legal.json` → `docs/`): "13 yaşından küçüklere yönelik değildir" ifadesi kaldırıldı. §12 Çocuklar yeniden yazıldı (karma kitle, toplanan en az veri, yarışma, reklam, veli başvurusu); §2, §5, §6, §7'ye yaş ekranı, çocuk reklam ayarı, Play ebeveyn denetimi ve yaş grubunun hukuki sebebi eklendi; Kullanım Koşulları §1'e yaş maddesi. `build_legal_pages.py` artık site dizinindeki Yarışma Kuralları bağlantısını da korur.
- **Mevcut oyuncular**: güncellemeden sonra yaş ekranı bir kez onlara da çıkar; hesap, skor ve anahtarlar değişmez.
- **Testler**: `tests/age.test.ts` (yaş hesabı, gruplar, tarafsız yıl listesi, saklanan değer, yarışma/takma ad kuralları). Toplam 58 test geçti, tsc ve lint temiz. Sunucu kodu değişmedi. Gerçek cihazda denenmedi.

## 24. Herkese açık sayfalar site deposuna taşındı; bu depo gizli

| | |
|---|---|
| Sürüm | değişmedi (2.1.0 / 14); yalnız depo düzeni |
| Neden | Oyun deposu gizli olunca GitHub Pages (ücretsiz planda) kapanır. Play Console, AdMob ve oyunun içindeki adresler değişmemeli. |

- `docs/` altındaki sayfalar (`index`, `privacy-policy`, `terms`, `licenses`, `delete-account`, `yarisma`, `store/play-icon-512.png`) site deposuna, `LenstedReal.github.io/istanbulstreetrunner/` klasörüne taşındı. GitHub Pages'ta kullanıcı sitesi kökten sunulduğu için `https://lenstedreal.github.io/istanbulstreetrunner/...` adresleri **aynen** çalışmaya devam eder; Play'deki gizlilik politikası ve hesap silme adresleri, oyundaki `LEGAL_BASE_URL` ve `CONTEST_RULES_URL`, sitedeki `app-ads.txt` (site kökünde, hep oradaydı) değişmedi.
- `scripts/build_legal_pages.py` artık yan dizindeki site deposuna yazar (`SITE_REPO` ile başka yol verilebilir); site deposu yoksa açıklayarak durur.
- `docs/` içinde yalnız bu günlük kaldı.
- Gizli depoda dikkat: GitHub Actions dakikaları (ayda 2.000) ve artifact depolama (500 MB) sınırlıdır; artifact saklama süresi zaten 7 gün (mapping 30 gün). Eski çalıştırmaları silmek depolamayı boşaltır.

## 25. Sürüm 2.1.1 (15): akıcılık ve küçük düzeltmeler

| | |
|---|---|
| Sürüm | **2.1.1**, versionCode **15** |
| Neden | Play Console uyarıları (büyük ekran, uçtan uca ekran, BitmapFactory, R8) ve iki oyuncuda görülen JS kilitlenmesi için kod baştan sona incelendi. Yalnız gerekli düzeltmeler; büyük değişiklik yok. |

- **Akıcılık** (`src/game/merge.ts`): sokak her 30 metrede bir sonraki parçayı tek parça hâline getiriyor (yaklaşık 10.000 köşe). Bu iş köşe başına Vector3 çağrılarıyla yapılıyordu ve koşu sırasında 30 metrede bir kısa takılmaya yol açabiliyordu. Artık aynı aritmetik düz dizilerle yapılıyor; sınır kutusu ve küresi de iki basit döngüde hesaplanıyor. Çıktı eskisiyle bit bit aynı (her semt karşılaştırıldı, yaklaşık 4,4 milyon köşe). JIT'siz ölçümde parça başına süre 30 ms'den 9 ms'ye indi.
- **Arka plana alınca duraklama** (`app/index.tsx`): koşu sırasında oyundan çıkılırsa (ana ekran tuşu, gelen arama) koşu duraklatılır, dönüşte duraklatma ekranı açılır; müzik de duraklatma tuşundaki gibi susar. Eskiden oyun açılır açılmaz koşu kaldığı yerden devam ediyor, oyuncu tepki veremeden çarpabiliyordu.
- **Büyük ekran** (`plugins/withAndroidGameCategory.js`): manifeste `android:appCategory="game"` eklendi. Android 16 ve sonrası tabletlerde ve katlanabilirlerde oyunların dikey kilidi korunur; telefonlarda değişiklik yok.
- **Sağlamlık**: RevenueCat abonelik dinleyicisi eksik alan gelirse hata vermez (`src/subscription.ts`); telefonda bozulmuş bir skor ya da ipucu listesi boş liste sayılır (`src/profile.tsx`).
- **Dokunulmayanlar**: sunucu (Render) ve backend; grafik ayarları, R8 ayarları ve kütüphane sürümleri aynı. Uçtan uca ekran (StatusBar, Material), R8 ve BitmapFactory önerileri kütüphanelerin kendi kodundan geliyor; oyunun kodu bu API'leri çağırmıyor. Hata yakalama katmanı bilerek eklenmedi (yutulan bir hata oyunu donmuş bırakabilir); kilitlenmenin asıl nedeni Play Console'daki hata kaydı gelince düzeltilecek.
- **Testler**: 58 test geçti, tsc temiz; değişen dosyalarda lint temiz (bu ortamda import kuralları çalışmadı, CI tam lint yapar). `expo config --type introspect` ile manifest doğrulandı: `appCategory="game"`, versionCode 15, dikey. Gerçek cihazda denenmedi.

## 26. Sürüm 3.0.0 (16): oyun baştan yenilendi, yarışma kalıcı iptal

| | |
|---|---|
| Sürüm | **3.0.0**, versionCode **16** |
| Neden | Oyunun tamamen yenilenmesi (5 yeni semt, gerçekçi görünüm, akıcılık), iPhone 17 Pro Max yarışmasının sunucu, site ve oyun içinde kalıcı iptali, InMobi'nin birincil reklam ağı olması, hoş geldin paketinin sunucuda gerçekten tek seferlik olması. |

- **Yarışma iptali**: sunucuda `POST /api/v2/admin/contest/cancel` (onay metni `CANCEL_PERMANENTLY`) yarışmayı `cancelled_permanently` durumuna geçirir; geri alınamaz, kazanan seçilmez, koşu kabul edilmez. Liderlik ekranında iptal kartı yalnız sunucunun verdiği `tab_visible_until` tarihine kadar görünür (telefon saati kullanılmaz). Ana menüde bir kez "Sevgili oyuncularımız…" duyurusu çıkar; "Okudum, anladım" sunucuya da yazılır (`POST /me/notices/{id}/ack`), aynı hesap başka telefonda tekrar görmez. Site: `yarisma.html` sabit iptal bandı ve aynı duyuru; kurallar kayıt olarak duruyor. Yönetim: `isr-yonetim.sh iptal`, `sekme-bitis`.
- **Hoş geldin paketi (50 anahtar)**: sunucu RevenueCat'ten aktif aboneliği ve Google Play sipariş kökünü (`GPA.xxxx`, yenileme eki atılmış) alır; `GRANT_PEPPER` ile HMAC işareti `grant_marks` koleksiyonuna yazılır. Hesap silinip yeniden açılsa da aynı abonelik ikinci kez paket alamaz. İşaret kişisel veri içermez, 3 yıl sonra kendiliğinden silinir. Eski kayıtlar için `anahtar-iz` (`/admin/grant-marks/backfill`).
- **Reklam**: InMobi birincil, AdMob yedek (yerel Expo modülü `modules/isr-inmobi`, InMobi SDK 11.1.1). Çocuk ve gençte yaş kısıtlı istek. Üyelik yalnız 3 koşuda bir çıkan geçiş reklamını ve parça değişimi reklamını kaldırır; "reklam izle, devam et" isteğe bağlı kalır. `app-ads.txt`'ye InMobi satırı eklendi. Konum izinleri manifestten engellendi.
- **5 yeni semt**: Fener · Balat, Kadıköy · Moda, Üsküdar · Kız Kulesi, Sultanahmet, Rumeli Hisarı · Bebek; 9 yeni engel (halılar, saksılar, hurdacı arabası, bisikletler, balık tezgâhı, bayrak dizisi, tur grubu, halı yığını, sandal), toplam 27. 2.x'te son semti bitirenlere Balat açık gelir.
- **Zorluk**: semt hedefleri yaklaşık %25–40 yükseldi, engel sıraları sıklaştı, karma desenler eklendi; seviye 9'a kadar hız artışı, görev büyümesi seviye 4'te sınırlı.
- **Güçlendiriciler**: aynı anda iki süreli güçlendirici yok, art arda aynısı yok, kalkan varken kalkan yok; kapalı şeride ya da karşıdan gelen aracın önüne altın/güçlendirici konmaz.
- **Dükkân**: koşucu fiyatları yükseldi (Ece 1500, Barış 2200, Lale 3000), 6 yeni koşucu, yeni şapka/ceket/ayakkabılar ve yeni kategori çanta; toplam 40 öğe, 25'i "Yeni" etiketli (satın alınınca etiket kalkar). Eski kayıtlarda çanta alanı yoksa varsayılan çanta verilir.
- **Akıcılık ve grafik**: 30/60/90 FPS seçeneği (90, 90 Hz+ ekranlarda; Android'den yüksek yenileme hızı `modules/isr-display` ile istenir), sabit son tarihli kare zamanlayıcı (`FramePacer`), otomatik çözünürlük gerçek ekran hızına göre. Kenar yumuşatma Otomatik/Kapalı/2×/4× (Yüksek ve Ultra'da 4×); sürücü hata verirse önce yalnız MSAA kapatılır. Sokak parçası kurulumu iki kareye bölündü (takılma azaldı); 60 FPS üstünde gölge haritası 3 karede 2 kez çizilir.
- **Gerçekçi görünüm**: gerçek oranlı insan koşucu (kadın/erkek beden, tüm kıyafetler ve çantalar), gerçek martı ve güvercin modelleri; Arnavut kaldırımı, asfalt, sıva cephe, taş, tuğla, kiremit, cam, deniz dokuları (prosedürel, yaklaşık 12 MB). Engel malzemeleri 4 sınıfta (boya, parlak, mat, ışıklı; ışık köşe rengiyle) toplandı: engel başına en çok 4, sokak parçası başına en çok 21 çizim çağrısı (`tests/scene.test.ts`).
- **Açılış**: Android açılış ekranı (splash) siyah zeminde LR logosu; ardından LenstedReal marka filmi, orijinal MP4 (10,7 sn, 1920×1080, sesli) sistem WebView'ında donanımla oynatılır (`assets/intro/brand.mp4`, 2,0 MB; ses ayarı kapalıysa sessiz). İlk açılışta tam oynar, sonraki açılışlarda dokununca geçilir. Film 4 sn içinde başlamazsa 3 sn LR logosu gösterilir; ekran her durumda en geç 16,3 sn'de kapanır (zamanlayıcılar bir kez kurulur, yeniden çizimler sıfırlamaz). Ardından siyah zeminde 15–20 sn'lik yükleme ekranı: "Sokaklar kuruluyor…", "Örnek araziler kuruluyor…", "Koşucu hazırlanıyor…", "Galata Kulesi yerine konuyor…" gibi 16 satır (TR/EN). Bu sürede uyuyan Render sunucusu uyandırılır, hesap bağlanır ve ilk koşunun oturumu hazırlanır; hazırsa 15. saniyede, sunucu uyanmasa da en geç 20. saniyede menü açılır (koşular kuyruğa girer). Son güvenlik: açılıştan 40 sn sonra menü her koşulda açıktır.
- **Skor gönderimi (sunucu uykudayken)**: önceden sunucu uyanmadan başlayan koşu "sıralamaya girmedi" oluyordu. Artık: Oyna'ya basınca oturum yoldaysa en çok 4 sn beklenir ("sunucu uyanıyor"). Yine yoksa koşu hemen başlar, oturum koşu sırasında arka planda alınır. Koşu telefonda kuyruğa yazılır ve sunucunun saati koşunun süresini kapsadığı anda kendiliğinden gönderilir (oturumu hiç olmayan koşu 24 saat saklanır, sunucu cevap verince yeni oturum alır). Sonuç ekranı doğru yazar: "Sunucu uyanıyor; koşun kaydedildi ve birazdan dünya sıralamasına kendiliğinden eklenecek." Gönderilince aynı ekran "Koşu sıralamaya eklendi" olur. Sunucuya ulaşılamazken her 30 sn'de bir ve uygulama öne gelince yeniden bağlanılır. Sunucu tarafında güvenlik ağı: oturumundan uzun bir koşu erken gelirse **425** ile geri çevrilir. Bu durumda hiçbir şey kaydedilmez ve oyuncu işaretlenmez, telefon 15 sn sonra tekrar dener. Hile denetimleri aynen geçerli; beklemek hile yapana bir şey kazandırmaz.
- **Metinler**: Türkçe/İngilizce metinler tarandı; yarışma metinleri iptale göre yeniden yazıldı, ipucu ifadeleri birleştirildi. Gizlilik politikası, koşullar, hesap silme ve lisanslar InMobi, işaret saklama ve yarışma iptaline göre güncellendi.
- **Ses**: 5 müzik parçası (~-14,3 LUFS, tepe ≤ -1 dBFS, sonları sönümlü; döngü geçişi kod içinde çapraz geçişli) ve 7 efekt denetlendi; bozulma yok, değiştirilmedi.
- **Gerçek cihazda denenmedi**: InMobi yerel modülü, duyuru ekranı ve yeni modeller CI derlemesi ve cihaz testiyle doğrulanmalı.

## 27. Sürüm 3.0.0 (17): cihaz testinden sonraki düzeltmeler

Sürüm adı 3.0.0 kalır; Play için yalnız sürüm kodu 17 olur. Production AAB etiketle değil, Actions → "Run workflow" → `production = true` ile derlenir (`v3.0.0` etiketi 54a4e66'da durur).

- **Açılış**: Android açılış ekranı (splash) tamamen siyah; LR marka filmi oynamaya başlayınca kalkar (`src/splash.ts`), böylece filmden önce küçük logo ya da yarım sahne görünmez. Film başlamazsa 6 sn sonra güvenlik zamanlayıcısı kaldırır.
- **Tam ekran**: durum çubuğu (bildirimler) ve gezinme tuşları/hareket çubuğu gizli; kenardan kaydırınca kısa süre görünür (`modules/isr-display` `setImmersive`, ek kütüphane yok). Uygulama öne geldiğinde ve her tam ekran reklamdan sonra yeniden uygulanır.
- **Uçan Halı**: 2.x tasarımı geri geldi (kırmızı halı, parlayan altın orta, altın püsküller).
- **Kenar yumuşatma**: MSAA render hedefleri kaldırıldı (expo-gl'de bazı GPU'larda hata veriyordu); son geçişte FXAA. Açıp kapatmak sahneyi yeniden kurmaz (donma bitti). Pipeline bir kez hata verirse oyun doğrudan çizime geçer, bunu hatırlar, döngüye girmez. Ayar: Otomatik / Açık / Kapalı.
- **Akıcılık**: HUD ayrı bir depodan beslenir; koşuda oyun ekranı saniyede ~12 kez yeniden çizilmez. Kareler ekran hızının tam kesirlerinde (eşit aralık). Doku boyutu ve kabartma kalite profiline göre (düşük cihaz dostu).
- **Skor gönderimi**: sunucu yanıtları ayrıştırılır (`finishFailure`): ağ/5xx yeniden dener, 425 ve 429 bekler, 401/403/404/410 koşuya yeni oturum alır (oturum koşuyu kapsayınca, en çok 2 kez), 409 "sıralamada" sayılır, yalnız 400/422 reddedilir. Reddedilen koşuda sonuç ekranı "(kod N)" gösterir.
- **Hız ve fizik**: hız artışı basamak yerine yumuşak eğri (ortalama tempo aynı, üst hız 32 m/s = sunucu sınırı); zıplama yüksekliği aynı, yüksek hızda süresi kısalır; satırlar arası en az 0,83 sn koşu payı.
- **Reklam**: InMobi önce, AdMob yedek akışı korundu; Google'ın izin servisi cevap vermezken InMobi çalışıyorsa `canRequestAds` artık doğru bildirir.

## 28. Sürüm 3.0.1 (18): reklam düzeyi ve güncel metinler

- **Reklam düzeyi**: oyun 3+ olduğu için Google'dan her yaş grubunda yalnızca genel izleyiciye uygun (G) reklam istenir (`src/ads/ads.native.ts`). Önceden 13–17 yaşta T, 18+ yaşta MA isteniyordu. InMobi tarafındaki içerik düzeyi InMobi panelinden ayarlanır.
- **Koşulların kabulü**: ilk açılışta (güncelleyen oyuncuya da bir kez) "Koşulları kabul ediyorum" ekranı; koşullar ve gizlilik oyunun içinde Türkçe ve İngilizce açılır. Kabul telefonda ve sunucuda tarihiyle tutulur (`POST /api/v2/me/notices/terms_2026_12/ack`, `terms_accepted_at`). Sunucuya ulaşılamazsa oyun açılır, kayıt sonraki açılışta gönderilir. Reklam isteği kabulden önce çıkmaz.
- **Reklam durumu**: Ayarlar'daki sürüm yazısına 7 kez dokununca AdMob ve InMobi'nin izin, SDK ve reklam birimi yanıtları (ret sebebiyle) görünür; hiçbir yere gönderilmez.
- **Hukuki metinler**: gizlilik, lisans ve hesap silme metinlerinin eski kalan tarihleri düzeltildi; gizlilikte reklam düzeyi, lisanslarda React Native WebView ve model/doku ifadesi güncellendi. Site sayfaları aynı JSON'dan üretildi.
- **Derleme**: "Run workflow" ekranında `inmobi_off` kutusu. InMobi hesabı onaylanana kadar işaretlenir: test modundaki InMobi her isteği doldurduğu için AdMob'a sıra gelmiyordu. İşaretlenmezse davranış aynıdır.
- **Araç**: `scripts/build_legal_pages.py` artık sitedeki canonical adresini ve telif satırını da yazar.
- Oynanış ve skor akışı değişmedi. Gerçek cihazda denenmedi.
