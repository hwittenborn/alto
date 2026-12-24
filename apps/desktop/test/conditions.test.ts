import { createBroker, createClient, defineInterface } from 'dbus-native';
import { expect, it } from 'vitest';
import { type Conditions, waitingFor, watchConditions } from '../src/main/conditions.ts';

const NETWORK = 'org.freedesktop.NetworkManager';
const MODEMS = 'org.freedesktop.ModemManager1';
const POWER = 'org.freedesktop.UPower';
const PROFILES = 'net.hadess.PowerProfiles';

const settings = { syncOnMetered: false, syncWhileRoaming: false, pauseOnLowBattery: true };

it('follows the network and the battery, with whichever services there are', async () => {
  // `ALTO_TEST_BUS` is the address of a real bus (dbus-daemon) to run this on instead.
  const broker = createBroker();
  const address =
    process.env.ALTO_TEST_BUS ??
    (await new Promise<string>((resolve) => broker.listen((_err, listening) => resolve(listening))));
  process.env.DBUS_SYSTEM_BUS_ADDRESS = address;
  process.env.DBUS_SESSION_BUS_ADDRESS = address;
  const services = createClient({ busAddress: address });

  /** An object of a service, as the real one has it. Returns how to change its properties. */
  const serve = async (path: string, name: string, properties: Record<string, { type: string; value: unknown }>) => {
    const object = defineInterface({ name, properties });
    await services.export(path, object);
    return (changes: Record<string, unknown>) => {
      Object.assign(object.impl, changes);
      services.emitPropertiesChanged(path, name, changes);
    };
  };
  let now: Conditions = {};
  const waits = (reason: string | null) =>
    expect.poll(() => waitingFor(now, settings)?.reason ?? null, { timeout: 5000 }).toBe(reason);

  try {
    await watchConditions((conditions) => (now = conditions));
    expect(waitingFor(now, settings)).toBe(null);

    const network = await serve('/org/freedesktop/NetworkManager', NETWORK, {
      Metered: { type: 'u', value: 3 },
      PrimaryConnectionType: { type: 's', value: '802-11-wireless' },
    });
    await services.ownName(NETWORK);
    await waits("Waiting for a network that isn't metered");
    network({ Metered: 4 });
    await waits(null);

    const modem = await serve(`/org/freedesktop/ModemManager1/Modem/0`, `${MODEMS}.Modem.Modem3gpp`, {
      RegistrationState: { type: 'u', value: 5 },
    });
    services.exportObjectManager('/org/freedesktop/ModemManager1');
    await services.ownName(MODEMS);
    network({ PrimaryConnectionType: 'gsm' });
    await waits('Waiting for roaming to end');
    modem({ RegistrationState: 1 });
    await waits(null);

    const battery = await serve('/org/freedesktop/UPower/devices/DisplayDevice', `${POWER}.Device`, {
      WarningLevel: { type: 'u', value: 1 },
    });
    const power = await serve('/org/freedesktop/UPower', POWER, { OnBattery: { type: 'b', value: true } });
    await services.ownName(POWER);
    battery({ WarningLevel: 3 });
    await waits('Waiting for the battery to charge');
    power({ OnBattery: false });
    await waits(null);

    const profiles = await serve('/net/hadess/PowerProfiles', PROFILES, {
      ActiveProfile: { type: 's', value: 'power-saver' },
    });
    await services.ownName(PROFILES);
    power({ OnBattery: true });
    battery({ WarningLevel: 1 });
    await waits('Waiting for Power Saver to be turned off');
    profiles({ ActiveProfile: 'balanced' });
    await waits(null);

    // A service that goes away doesn't hold anything off.
    network({ Metered: 1 });
    await waits("Waiting for a network that isn't metered");
    await services.releaseName(NETWORK);
    await waits(null);
  } finally {
    await services.close();
    broker.close();
  }
});
