# sofaTV

A self-hosted video room with synchronized playback, text chat, and video calls for two. Both participants can play, pause, and seek.

- Upload MP4 or MKV files, browse series by season, or open public RUTUBE links.
- Check free space and download selected episodes with optional qBittorrent integration.
- Resume playback from a shared watch history.
- Play a local MP4 copy in sync when streaming is slow.
- Check buffered playback time and choose WebVTT subtitles.
- Switch audio tracks and buffer while paused on [prepared HLS streams](docs/GUIDE.md#подготовка-потока).
- Share a screen or browser tab in a call, with audio when available.
- Keep cameras and chat visible in full screen.
- Stay in a call while browsing the library. Choose a theme and profile avatar.
- Pet and move a pixel puppy that naps during playback.
- Review the estimated space savings before deleting movies, episodes, seasons, or entire series.

## Quick start

Requires Git and Node.js 24+. MKV processing requires FFmpeg and ffprobe and removes the server-side MKV after verification. On Windows PowerShell, use `npm.cmd` in place of `npm`.

```sh
git clone --branch v0.9.0 https://github.com/H8R0000/sofaTV.git
cd sofaTV
npm ci
npm run build
npm start
```

Open [sofaTV](http://127.0.0.1:3210/) on the server. Keep the `media/` directory when updating. It stores videos, watch history, and rooms.

## Network access

Stop the local server with Ctrl+C before switching modes. Both participants must join the same room on the same server.

- **Tailscale** — Run `tailscale serve 3212`, then `npm run tailscale -- <hostname>` in another terminal. Use the hostname from Serve without `https://`. Open the HTTPS URL for camera and microphone access.
- **Trusted LAN** — Run `npm run lan -- <local-ip>` and share the generated invite link.

Anyone with access can upload, download, and permanently delete videos. Keep the server off the public internet.

## Development

Run `npm run dev` or press F5 in VS Code. Open [127.0.0.1:5173](http://127.0.0.1:5173/). Run `npm test` for tests and `npm run build` for type checking and the production build.

[Setup guide (RU)](docs/GUIDE.md) · [Architecture (RU)](docs/ARCHITECTURE.md) · [Releases](https://github.com/H8R0000/sofaTV/releases) · [MIT](LICENSE)
