# AloneMail

The alo.ne mail app for your computer and phone. Download it for [Windows](https://github.com/Alo-ne/Apps/releases/latest/download/AloneMail-Setup.exe), [Android](https://github.com/Alo-ne/Apps/releases/latest/download/AloneMail.apk) or Linux ([deb](https://github.com/Alo-ne/Apps/releases/latest/download/AloneMail.deb), [rpm](https://github.com/Alo-ne/Apps/releases/latest/download/AloneMail.rpm), [Arch](https://github.com/Alo-ne/Apps/releases/latest/download/AloneMail.pkg.tar.zst))

This repository holds exactly the code the app is built from. Every release is built by GitHub from its tag, see `.github/workflows/release.yml`.

- `apps` is the app itself, in Go with [Wails](https://wails.io)
- `frontend` is the part of the alo.ne website that the app shows

## Build it yourself

You need Go 1.26, Node 24 and make.

```
npx bun install --cwd frontend
npm ci --prefix apps/ui
NEXT_PUBLIC_PASSWORD_PUBLIC_KEY=<key> make -C apps windows
```

For Linux, run `make -C apps packages VERSION=1.0.0` with the same key, GTK 4 and WebKitGTK 6.0. The packages need Ubuntu 24.04, Debian 13, a recent Fedora or Arch.

For Android, run `NEXT_PUBLIC_PASSWORD_PUBLIC_KEY=<key> make -C apps android` on Linux with the Android SDK (`ANDROID_HOME`), NDK 29.0.14206865 and Java 21.

The key is public, it is the `NEXT_PUBLIC_PASSWORD_PUBLIC_KEY` in the build log of a release.

## Licence

[GPL-3.0](LICENSE)
