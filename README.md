# Istanbul Street Runner

İstanbul sokaklarında geçen sonsuz koşu oyunu. Android (Google Play), sürüm **3.0.0 (16)**, paket `com.lenstedreal.istanbulrunner`.

İstiklal'den Rumeli Hisarı'na on semt, her semt bir seviye. Tramvaydan kaç, simit arabasının üstünden atla, martıya simidini kaptırma.

## Yapı

| Klasör | İçerik |
|---|---|
| `frontend/` | Expo SDK 57, React Native, expo-router, three.js (expo-gl, WebGL2) — oyun ve arayüz |
| `frontend/src/game/` | Motor: sahne, render hattı (ACES, bloom), semtler, engeller, desenler, kalite profilleri |
| `backend/` | FastAPI + MongoDB (PyMongo Async): hesap, skor, anti-cheat, arkadaşlar, görevler, bulut kayıt |
| `docs/` | `CHANGELOG_TR.md` (ayrıntılı değişiklik günlüğü). Herkese açık sayfalar (gizlilik, koşullar, lisanslar, hesap silme, yarışma kuralları ve iptal duyurusu) site deposunda: `LenstedReal.github.io/istanbulstreetrunner/` → https://lenstedreal.github.io/istanbulstreetrunner/ |
| `scripts/` | Hukuk sayfası üretimi, MongoDB yedek/geri yükleme, göç, AAB doğrulama |
| `.github/workflows/` | `android-apk.yml` (tsc, lint, test → APK + AAB), `backend.yml` (pytest, gerçek MongoDB) |

## Geliştirme

```bash
# Sunucu
cd backend && pip install -r requirements-dev.txt
cp .env.example .env            # MONGO_URL ve DB_NAME
uvicorn server:app --reload --port 8001

# Oyun
cd frontend && npm ci
cp .env.example .env            # EXPO_PUBLIC_BACKEND_URL
npx expo run:android

# Testler
cd frontend && npm test && npx tsc --noEmit && npm run lint
cd backend && python -m pytest -q
```

## Yayın

- **APK / AAB**: her push'ta GitHub Actions **test** derlemesi alır (Google test reklamları). `vX.Y.Z` etiketi push edilince (etiket `frontend/app.json` sürümüyle aynı olmalı) **üretim** derlemesi alınır: gerçek InMobi (birincil) ve AdMob (yedek) reklam birimleri, test modu kapalı; InMobi kimlikleri repo değişkenlerinden (`EXPO_PUBLIC_INMOBI_*`) gelir, yoksa üretim derlemesi durur; Play'e giden AAB budur (`istanbulstreetrunner-aab-production`). İmza anahtarları repo secret'larında.
- **Sunucu**: Render (`render.yaml`), `main`'den otomatik dağıtım. Ortam değişkenleri: `MONGO_URL`, `DB_NAME`, isteğe bağlı `ADMIN_SECRET`, `RESERVED_NICKNAMES`, `REVENUECAT_SECRET_KEY`; RevenueCat tanımlıysa `GRANT_PEPPER` zorunlu (hoş geldin paketinin tek seferlik işareti).
- **Yönetici uçları** (`/api/v2/admin/*`, yalnız `ADMIN_SECRET` tanımlıyken): oyuncu listesi, seçili oyuncuları arşivleyip silme, kayıp hesap için aktarma kodu (`transfer-code`), yarışmayı kalıcı iptal (`contest/cancel`), hoş geldin işaretlerini geriye dönük yazma (`grant-marks/backfill`). Termux'tan: `isr-yonetim.sh`. Ayrıntı: [`docs/CHANGELOG_TR.md`](docs/CHANGELOG_TR.md) §16.
- **Hukuk sayfaları**: `frontend/src/legal/legal.json` → `python scripts/build_legal_pages.py` → yan dizindeki `LenstedReal.github.io/istanbulstreetrunner/` (site deposu; commit'leyip gönder).
- Ayrıntılı değişiklik günlüğü: [`docs/CHANGELOG_TR.md`](docs/CHANGELOG_TR.md).

## Lisans ve kaynaklar

Kod © LenstedReal. Kullanılan yazı tipleri, kütüphaneler ve müzikler için [lisanslar sayfası](https://lenstedreal.github.io/istanbulstreetrunner/licenses.html).

İletişim: contact.istanbulrunner@proton.me
