# Alto

<div>
  <a href="https://flathub.org/apps/com.hunterwittenborn.Alto">
     <img width="138" alt="Get it on Flathub" src="https://flathub.org/api/badge?svg&locale=en" />
  </a>
  <a href="https://snapcraft.io/alto">
     <img width="150" alt="Get it from the Snap Store" src=https://snapcraft.io/en/dark/install.svg />
  </a>
  <br />
  <br />
</div>

Alto keeps folders on your computer in sync with your cloud storage, such as Google Drive, Dropbox, OneDrive, Proton Drive and
[more](#supported-providers). It's built to look and feel native on your desktop, with current support for Linux
(GNOME specifically, with apps for macOS, Windows, and Android in the works).

> [!NOTE]
> Looking for the old Celeste code? It's on the [`celeste-rs`](https://github.com/hwittenborn/alto/tree/celeste-rs)
> branch.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://alto.hunterwittenborn.com/media/readme-dark.png" />
  <img alt="Alto's main window" src="https://alto.hunterwittenborn.com/media/readme-light.png" />
</picture>

## Features

- **True two-way sync.** New files, edits and deletions go both ways.
- **All your clouds in one place.** Connect as many accounts as you like, across different providers, and sync folders
  from all of them at once.
- **Safe across several computers.** Before overwriting or deleting anything, Alto checks that things haven't changed
  since it last looked, so a change made on another computer in the meantime is never lost.
- **Shared exclusions.** Skip files with `.gitignore`-style patterns in the folder's `.altoignore`. It syncs too, so
  every computer skips the same files.

## Supported providers

- Google Drive
- Dropbox
- OneDrive
- Proton Drive
- Nextcloud
- ownCloud
- Jottacloud (and the services built on it, like Telia Cloud, Tele2 Cloud and Elgiganten Cloud)
- WebDAV

More cloud providers are on the way. Want one that isn't listed?
[Open an issue](https://github.com/hwittenborn/alto/issues), or see
[`CONTRIBUTING.md`](CONTRIBUTING.md#adding-a-provider) to add it yourself.

## Coming from Celeste?

Alto is the successor to [Celeste](https://github.com/hwittenborn/celeste), rebuilt from the ground up. It doesn't
import Celeste's settings, so you'll need to add your accounts and folders again.

## Contributing

To build Alto from source, see how it works, or help out, read [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

[GPL-3.0-or-later](LICENSE)
