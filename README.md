# DASHero — Android roguelite (Archero-like)

Мобильная игра для Android: top-down arena shooter / roguelite в духе Archero, с упором на удержание: комбо-система, 3 режима, 22 способности, 4 героя, боссы, испытание дня и мета-прогресс.

## Игра

- **Классика** — комнаты с волнами врагов, боссы каждые 5 комнат, финальный босс на 10-й.
- **Бесконечность** — враги масштабируются, боссы каждые 7 комнат, ранний выход с золотом.
- **Испытание дня** — одинаковый модификатор для всех игроков, награда за лучший результат дня.
- **Автострельба** стоя, стрельба-на-ходу, рывок с i-frames, 22 способности (3 редкости, стакаются до 5), дроны, цепная молния, взрывы, сплиттеры.
- **Мета**: 4 героя (один бесплатный, остальные за кристаллы), 8 постоянных улучшений за золото, 20 достижений с наградами, счётчики и рекорды.
- Сохранение в `localStorage`, генеративный звук (WebAudio), экран управления: джойстик + кнопка рывка (тач) или WASD/Space (клавиатура).

## Структура

```
game/            HTML5-игра (index.html, css/, js/)
  js/data.js     контент: герои, способности, враги, боссы, достижения, моды дня
  js/core.js     сейв, звук, ввод (джойстик/клавиатура)
  js/game.js     движок: комнаты, волны, бой, боссы, прогресс, рендер
  js/ui.js       экраны меню/HUD/оверлеи
android/         нативная обёртка
  smali/         MainActivity (WebView, fullscreen, portrait)
  res/           иконка лаунчера
  AndroidManifest.xml
scripts/build_apk.sh   полный pipeline сборки APK
dist/Dashero-v1.0.0.apk  готовый APK
```

## Сборка APK

Тулчейн без Gradle/Android SDK: `aapt2` → `smali→dex` → `zipalign` → `apksigner` (v1+v2+v3).

```bash
./scripts/build_apk.sh
# → dist/Dashero-v1.0.0.apk
```

Требования (уже положены в `.tools/` при разработке): `aapt2`, `android.jar`, `smali.jar`, `zipalign` (+`libc++.so` в `ziplib/`), `apksigner.jar`, Java (здесь — jdk4py из `.venv`).

Подпись: самописный keystore `android/dashero.keystore` (alias `dashero`, пароль `dashero123`) — для релиза заменить своим.

## Локальный запуск (браузер)

```bash
python3 -m http.server 8080 --directory game
# → http://localhost:8080/
```

Тест: `node scripts/smoke_test.js` (нужен `npm install jsdom`).

## Установка APK

Скопируй `dist/Dashero-v1.0.0.apk` на устройство, разреши установку из неизвестных источников, открой файл. minSdk 21 (Android 5.0+).
