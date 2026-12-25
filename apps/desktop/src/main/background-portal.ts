import { type MessageBus, sessionBus } from 'dbus-native';
import { on } from 'node:events';

const PORTAL = 'org.freedesktop.portal.Desktop';
const REQUEST = 'org.freedesktop.portal.Request';

/**
 * Asks the desktop to start Alto in the background at login, or to stop doing
 * so. The desktop may ask the user first. Resolves with whether it will.
 */
export async function requestAutostart(enabled: boolean): Promise<boolean> {
  const bus = sessionBus();
  try {
    return await request(bus, enabled);
  } finally {
    await bus.close();
  }
}

async function request(bus: MessageBus, enabled: boolean): Promise<boolean> {
  // From before the call, so an answer that comes right away isn't missed.
  const messages = on(bus.connection, 'message', { close: ['close'] });
  await bus.addMatch(`type='signal',sender='${PORTAL}',interface='${REQUEST}',member='Response'`);
  const handle = await bus.invoke<string>({
    destination: PORTAL,
    path: '/org/freedesktop/portal/desktop',
    interface: 'org.freedesktop.portal.Background',
    member: 'RequestBackground',
    signature: 'sa{sv}',
    body: [
      '',
      [
        ['reason', ['s', 'Alto keeps your files in sync while its window is closed.']],
        ['autostart', ['b', enabled]],
        // The portal adds `flatpak run` to it.
        ['commandline', ['as', ['alto', '--background']]],
      ],
    ],
  });
  for await (const [message] of messages) {
    if (message.path !== handle || message.interface !== REQUEST || message.member !== 'Response') continue;
    const [, results] = message.body as [number, { autostart?: boolean }];
    return results.autostart === true;
  }
  throw new Error('The session bus closed before the desktop answered');
}
