import { readFile, writeFile } from 'node:fs/promises';

interface Installer {
  appIdentifier: string;
  specPath: string;
  copyLinuxIcons(): Promise<unknown>;
  createDesktopFile(): Promise<unknown>;
  createSpec(): Promise<void>;
}

/**
 * The deb and rpm makers name the launcher and the icon after the package,
 * and have no option for it. Name them after the app's ID instead, as desktops
 * expect. The package, command and `/usr/lib` folder keep the package's name.
 *
 * This is a stopgap until electron-installer-common releases its `desktopId`
 * option (newer than 0.10.4), which names the launcher. It doesn't name the icon.
 * https://github.com/electron-userland/electron-installer-common/pull/233
 */
export async function useAppId(id: string): Promise<void> {
  // Neither has types, and they're only installed on Linux.
  for (const name of ['electron-installer-debian', 'electron-installer-redhat']) {
    const { Installer }: { Installer: { prototype: Installer } } = await import(name);
    const { prototype } = Installer;
    for (const method of ['copyLinuxIcons', 'createDesktopFile'] as const) {
      const original = prototype[method];
      prototype[method] = function (this: Installer) {
        return original.call(Object.create(this, { appIdentifier: { value: id } }));
      };
    }
    if (!prototype.createSpec) continue;
    const { createSpec } = prototype;
    // The spec lists the package's files.
    prototype.createSpec = async function (this: Installer) {
      await createSpec.call(this);
      const spec = await readFile(this.specPath, 'utf8');
      const files = /(?<=^\/usr\/share\/(?:applications|pixmaps)\/)[^/]+(?=\.\w+$)/gm;
      await writeFile(this.specPath, spec.replace(files, id));
    };
  }
}
