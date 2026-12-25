import { createBroker, createClient, defineInterface } from 'dbus-native';
import { expect, it } from 'vitest';
import { requestAutostart } from '../src/main/background-portal.ts';

const HANDLE = '/org/freedesktop/portal/desktop/request/1_1/alto';

it('asks the desktop to start Alto at login, and goes by its answer', async () => {
  // `ALTO_TEST_BUS` is the address of a real bus (dbus-daemon) to run this on instead.
  const broker = createBroker();
  const address =
    process.env.ALTO_TEST_BUS ??
    (await new Promise<string>((resolve) => broker.listen((_err, listening) => resolve(listening))));
  process.env.DBUS_SESSION_BUS_ADDRESS = address;
  const desktop = createClient({ busAddress: address });

  let allowed = true;
  let early = false;
  let asked: Record<string, unknown> = {};
  const respond = (path: string, code: number, autostart: boolean) =>
    desktop.sendSignal(path, 'org.freedesktop.portal.Request', 'Response', 'ua{sv}', [
      code,
      [
        ['background', ['b', allowed]],
        ['autostart', ['b', autostart]],
      ],
    ]);

  try {
    await expect(requestAutostart(true)).rejects.toThrow();

    await desktop.export(
      '/org/freedesktop/portal/desktop',
      defineInterface({
        name: 'org.freedesktop.portal.Background',
        methods: {
          RequestBackground: {
            in: { parent_window: 's', options: 'a{sv}' },
            out: { handle: 'o' },
            handler: ({ options }: { options: Record<string, unknown> }) => {
              asked = options;
              const answer = () => {
                // Another request's answer is not ours.
                respond(`${HANDLE}2`, 0, !(allowed && options.autostart));
                respond(HANDLE, allowed ? 0 : 1, allowed && options.autostart === true);
              };
              if (early) answer();
              else setTimeout(answer, 100);
              return HANDLE;
            },
          },
        },
      }),
    );
    await desktop.ownName('org.freedesktop.portal.Desktop');

    expect(await requestAutostart(true)).toBe(true);
    expect(asked).toMatchObject({ autostart: true, commandline: ['alto', '--background'] });
    expect(await requestAutostart(false)).toBe(false);
    expect(asked).toMatchObject({ autostart: false });

    early = true;
    expect(await requestAutostart(true)).toBe(true);
    allowed = false;
    expect(await requestAutostart(true)).toBe(false);
  } finally {
    await desktop.close();
    broker.close();
  }
});
