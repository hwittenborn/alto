/** What Linux says about the network and the battery, over D-Bus: whether it's a good time to sync. */
import { type MessageBus, sessionBus, systemBus } from 'dbus-native';
import type { Settings } from '@/ipc-shared';

export interface Conditions {
  metered?: boolean;
  roaming?: boolean;
  /** Always false while plugged in, like `powerSaver`. */
  lowBattery?: boolean;
  powerSaver?: boolean;
}

/** What syncing waits for, if anything. `skippable`: not when someone asks for a sync. */
export function waitingFor(now: Conditions, settings: Settings): { reason: string; skippable: boolean } | null {
  const wait = (reason: string, skippable: boolean) => ({ reason, skippable });
  if (now.roaming && !settings.syncWhileRoaming) return wait('Waiting for roaming to end', false);
  if (now.metered && !settings.syncOnMetered) return wait("Waiting for a network that isn't metered", false);
  if (now.lowBattery && settings.pauseOnLowBattery) return wait('Waiting for the battery to charge', true);
  if (now.powerSaver && settings.pauseOnLowBattery) return wait('Waiting for Power Saver to be turned off', true);
  return null;
}

/** Longer than any of these services takes, and shorter than anyone wants to wait for Alto to start. */
const TIMEOUT = 3000;

const NETWORK = 'org.freedesktop.NetworkManager';
const MODEMS = 'org.freedesktop.ModemManager1';
const MODEM = 'org.freedesktop.ModemManager1.Modem.Modem3gpp';
const POWER = 'org.freedesktop.UPower';
const BATTERY = 'org.freedesktop.UPower.Device';
const PROFILES = 'org.freedesktop.UPower.PowerProfiles';
/** What PROFILES was called before version 0.20 of power-profiles-daemon. */
const OLD_PROFILES = 'net.hadess.PowerProfiles';
const PORTAL = 'org.freedesktop.portal.Desktop';
const PORTAL_PATH = '/org/freedesktop/portal/desktop';
const PORTAL_NETWORK = 'org.freedesktop.portal.NetworkMonitor';
const PORTAL_PROFILE = 'org.freedesktop.portal.PowerProfileMonitor';

const pathOf = (service: string) => `/${service.replaceAll('.', '/')}`;
const BATTERY_PATH = `${pathOf(POWER)}/devices/DisplayDevice`;

/** The answer, or undefined from a service that's missing or that Alto may not ask. */
function call<T>(bus: MessageBus, destination: string, path: string, method: string, ...body: string[]) {
  const [, iface, member] = /^(.*)\.(\w+)$/.exec(method)!;
  const message = { destination, path, interface: iface, member, signature: 's'.repeat(body.length), body };
  return bus.invoke<T>(message, { timeout: TIMEOUT }).catch(() => undefined);
}

function property<T>(bus: MessageBus, service: string, name: string, path = pathOf(service), iface = service) {
  return call<T>(bus, service, path, 'org.freedesktop.DBus.Properties.Get', iface, name);
}

async function isMetered(system: MessageBus, session: MessageBus) {
  const metered = await property<number>(system, NETWORK, 'Metered');
  // Yes, or NetworkManager's guess that it is (like a phone's hotspot).
  if (metered !== undefined) return metered === 1 || metered === 3;
  // A snap can only ask the desktop's portal.
  return call<boolean>(session, PORTAL, PORTAL_PATH, `${PORTAL_NETWORK}.GetMetered`);
}

/** Whether the connection in use is mobile data, abroad. */
async function isRoaming(system: MessageBus) {
  if ((await property(system, NETWORK, 'PrimaryConnectionType')) !== 'gsm') return false;
  type Objects = Record<string, Record<string, Record<string, unknown>>>;
  const method = 'org.freedesktop.DBus.ObjectManager.GetManagedObjects';
  const modems = (await call<Objects>(system, MODEMS, pathOf(MODEMS), method)) ?? {};
  // MMModem3gppRegistrationState: the three kinds of roaming.
  return Object.values(modems).some((modem) => [5, 7, 10].includes(Number(modem[MODEM]?.RegistrationState)));
}

async function isPowerSaving(system: MessageBus, session: MessageBus) {
  const profile =
    (await property(system, PROFILES, 'ActiveProfile')) ?? (await property(system, OLD_PROFILES, 'ActiveProfile'));
  if (profile !== undefined) return profile === 'power-saver';
  return property<boolean>(session, PORTAL, 'power-saver-enabled', PORTAL_PATH, PORTAL_PROFILE);
}

async function read(system: MessageBus, session: MessageBus): Promise<Conditions> {
  const [metered, roaming, onBattery, level, saving] = await Promise.all([
    isMetered(system, session),
    isRoaming(system),
    property<boolean>(system, POWER, 'OnBattery'),
    property<number>(system, POWER, 'WarningLevel', BATTERY_PATH, BATTERY),
    isPowerSaving(system, session),
  ]);
  return {
    metered,
    roaming,
    // Low, critical, or about to turn off.
    lowBattery: onBattery && Number(level) >= 3,
    powerSaver: onBattery && saving,
  };
}

const changed = (path: string, iface: string) =>
  `type='signal',member='PropertiesChanged',path_namespace='${path}',arg0='${iface}'`;
const cameOrWent = (service: string) =>
  `type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${service}'`;

const SYSTEM_SIGNALS = [
  ...[NETWORK, POWER, PROFILES, OLD_PROFILES].map((service) => changed(pathOf(service), service)),
  changed(BATTERY_PATH, BATTERY),
  changed(pathOf(MODEMS), MODEM),
  ...[NETWORK, MODEMS, POWER, PROFILES, OLD_PROFILES].map(cameOrWent),
];
const SESSION_SIGNALS = [
  `type='signal',interface='${PORTAL_NETWORK}',member='changed'`,
  changed(PORTAL_PATH, PORTAL_PROFILE),
  cameOrWent(PORTAL),
];

/** Calls `onChange` with how things are, and again after every change. Resolves after the first time. */
export async function watchConditions(onChange: (now: Conditions) => void): Promise<void> {
  const system = systemBus();
  // Where it is when nothing says otherwise.
  const usual = `unix:path=${process.env.XDG_RUNTIME_DIR}/bus`;
  const session = sessionBus({ busAddress: process.env.DBUS_SESSION_BUS_ADDRESS || usual });
  let stale = false;
  let reading = false;
  const update = async () => {
    stale = true;
    if (reading) return;
    reading = true;
    while (stale) {
      stale = false;
      onChange(await read(system, session));
    }
    reading = false;
  };
  const watch = async (bus: MessageBus, signals: string[]) => {
    // No bus means no services: nothing to wait for.
    bus.connection.on('error', () => {});
    bus.connection.on('close', () => void update());
    bus.connection.on('message', (message) => {
      if (message.type === 4) void update();
    });
    await Promise.all(signals.map((rule) => bus.addMatch(rule).catch(() => {})));
  };
  await Promise.all([watch(system, SYSTEM_SIGNALS), watch(session, SESSION_SIGNALS)]);
  await update();
}
