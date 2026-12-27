# SofaTV

A self-hosted video room with synchronized playback, text chat, and video calls for two. Both participants can play, pause, and seek.

- Upload MP4 or MKV files, browse series by season, or open public RUTUBE links.
- Check free space and download selected episodes with optional qBittorrent integration.
- Resume playback from a shared watch history.
- Play a local MP4 copy in sync when streaming is slow.
- Check buffered playback time and choose WebVTT subtitles.
- Switch audio tracks and buffer while paused on [prepared HLS streams](docs/GUIDE.md#подготовка-потока).
- Share a screen or browser tab in a call, with audio when available.
- Keep cameras and chat visible in full screen.
- Call a friend from the living room, change the lights and weather together, or close the movie for both viewers.
- Stay in a call while browsing the library. Choose a theme and profile avatar.
- Pick up the puppy, feed it, or put it to bed.
- Review the estimated space savings before deleting movies, episodes, seasons, or entire series.

## Quick start

Requires Git and Node.js 24+. MKV processing requires FFmpeg and ffprobe and removes the server-side MKV after verification. On Windows PowerShell, use `npm.cmd` in place of `npm`.

```sh
git clone --branch v0.15.0 https://github.com/H8R0000/sofaTV.git
cd sofaTV
npm ci
npm run build
npm start
```

Open [SofaTV](http://127.0.0.1:3210/) on the server. Keep the `media/` directory when updating. It stores videos, watch history, rooms, and Tailscale profiles.

В [списке участников](docs/product/interface.md#профили-и-присутствие) видно, кто в сети и что смотрит. Через Tailscale имя и аватар сохраняются на сервере.

## SofaTV Desktop для Windows

Для Windows x64 скачайте и запустите [sofaTV-Setup.exe](https://github.com/H8R0000/sofaTV/releases/download/v0.15.0/sofaTV-Setup.exe). Установка для текущего пользователя создаёт ярлыки на рабочем столе и в меню «Пуск». Node.js на компьютере зрителя не требуется. Для доступа через Tailscale подключите его отдельно. При первом запуске введите HTTPS-адрес сервера. Для смены сервера нажмите Ctrl+Shift+S. С версии 0.13.0 «Сменить сервер» и «Обновления» доступны через [шестерёнку у профиля](docs/product/desktop.md#автозапуск-и-трей) на вкладке «Приложение». В версии 0.11.3 они находятся в верхнем меню.

Чтобы изменить [автозапуск и скрытие в трей](docs/product/desktop.md#автозапуск-и-трей), откройте настройки шестерёнкой рядом с профилем или через меню значка SofaTV в трее. В версии 0.11.0 настройки доступны в верхнем меню. Для завершения работы выберите «Выйти» в меню трея.

Если SofaTV уже установлена, закройте её и проверьте версии и папку. Выберите «Обновить» или «Переустановить», если версии совпадают. Мастер удалит прежнюю версию и сохранит профиль. Отменить установку можно до подтверждения.

### Запуск из исходников и сборка установщика

После корневого `npm.cmd ci` выполните из корня проекта в PowerShell

```powershell
npm.cmd --prefix desktop ci
npm.cmd run desktop
```

Для следующих запусков с выбранным HTTPS-сервером достаточно второй команды. При первом запуске Electron скачивает свои бинарные файлы.

Чтобы проверить локальные изменения сайта и оболочки вместе, выполните из корня `npm.cmd run desktop:dev`. [Перезапуск и остановка](docs/GUIDE.md#разработка-в-vs-code).

Установщики собираются на Windows x64 с системным .NET Framework 4.x (WPF и `Framework64\v4.0.30319\csc.exe`). Обе команды сборки установщика запускают тесты мастера. Для самой установки интернет не требуется.

Чтобы заранее заполнить поле первого запуска, запишите HTTPS-адрес одной строкой в `.local-bin/desktop-server.txt` в корне проекта. Файл остаётся вне Git. Сохранённый выбор имеет приоритет. [Проверка подключения, звонка и показа экрана](docs/product/desktop.md#sofatv-desktop-для-windows).

| Команда из корня | Установщик Windows x64 |
|---|---|
| `npm.cmd run desktop:setup` | `desktop/release/public/sofaTV-Setup.exe` без адреса |
| `npm.cmd run desktop:personal` | `desktop/release/sofaTV-Setup.exe` с адресом из локального файла |

Персональный установщик содержит адрес сервера в открытом виде. Для публичного распространения используйте сборку без адреса. Обе команды выполняют проверку состава пакета без публикации.

### Обновления Desktop

В версии 0.11.1 откройте «Обновления», нажмите «Обновить» и пройдите мастер. С версии 0.11.2 приложение [скачивает обновления в фоне](docs/product/desktop.md#обновления-desktop). Нажмите на уведомление Windows или откройте «Обновления» через настройки Desktop или меню трея. Выберите «Обновить и перезапустить» либо «Позже». При запуске из исходников установка отключена.

## Выпуск и установка обновлений

Откройте [Actions → SofaTV](https://github.com/H8R0000/sofaTV/actions/workflows/sofatv.yml), выберите Run workflow из main, введите новую версию без `v` и краткое описание на английском. [Первичная настройка Linux, диагностика и откат](docs/GUIDE.md#автообновление-linux). [Проверка обновлений Desktop](docs/product/desktop.md#обновления-desktop).

## Network access

Stop the local server with Ctrl+C before switching modes. Both participants must join the same room on the same server.

- **Tailscale** — Run `tailscale serve 3212`, then `npm run tailscale -- <hostname>` in another terminal. Use the hostname from Serve without `https://`. Open the HTTPS URL for camera and microphone access.
- **Trusted LAN** — Run `npm run lan -- <local-ip>` and share the generated invite link.

Anyone with access can upload, download, and permanently delete videos. Keep the server off the public internet.

## Development

Run `npm run dev` or press F5 in VS Code. Open [127.0.0.1:5173](http://127.0.0.1:5173/). Run `npm test` for tests and `npm run build` for type checking and the production build.

[Setup guide (RU)](docs/GUIDE.md) · [Architecture (RU)](docs/ARCHITECTURE.md) · [История изменений](CHANGELOG.md) · [Releases](https://github.com/H8R0000/sofaTV/releases) · [MIT](LICENSE)
