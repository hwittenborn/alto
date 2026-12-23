import {
  type ActionError,
  getProvider,
  type ProviderDefinition,
  type ProviderFieldId,
  type ProviderId,
  type ProviderValues,
  PROVIDERS,
  signsInWithBrowser,
  validateLoginForm,
} from '@alto/core';
import { useAlto, useAltoState } from '@alto/react';
import {
  AdwActionRow,
  AdwClamp,
  AdwComboRow,
  AdwDialog,
  AdwEntryRow,
  AdwHeaderBar,
  AdwNavigationView,
  AdwPasswordEntryRow,
  AdwPreferencesGroup,
  AdwPreferencesPage,
  AdwStatusPage,
  AdwToolbarView,
  GtkBox,
  GtkButton,
  GtkExpander,
  GtkImage,
  GtkLabel,
  GtkMenuButton,
  GtkRevealer,
  type GtkMenuModel,
  GtkScrolledWindow,
  GtkSpinner,
  GtkWindowTitle,
} from '@gtk-js/adwaita';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProviderAvatar } from '../providers';
import { host } from '../ui';
import { ErrorDialog } from './ErrorDialog';

function uniqueName(base: string, existing: string[]): string {
  if (!existing.includes(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base} ${i}`;
    if (!existing.includes(candidate)) return candidate;
  }
}

/** The providers to pick from. Bare, without its title and description, under the login page's welcome. */
function ProviderPicker({ bare, onPick }: { bare?: boolean; onPick(id: ProviderId): void }) {
  return (
    <AdwPreferencesGroup
      title={bare ? undefined : 'Server Type'}
      description={bare ? undefined : 'Choose where the files you want to sync are stored.'}
    >
      {PROVIDERS.map((p) => (
        <AdwActionRow
          key={p.id}
          title={p.label}
          subtitle={p.auth === 'oauth' ? 'Sign in with your browser' : 'Sign in with a password'}
          activatable
          onActivated={() => onPick(p.id)}
          data-provider={p.id}
          prefixWidget={<ProviderAvatar provider={p.id} size={32} />}
          suffixWidget={<GtkImage iconName="GoNext" />}
        />
      ))}
    </AdwPreferencesGroup>
  );
}

/**
 * What goes on a button that starts a Google Drive login: Google's branding
 * requires its "G" and a Sign in with Google label there.
 */
function GoogleSignIn() {
  return (
    <GtkBox spacing={8}>
      <GtkImage iconName="GoogleG" pixelSize={16} valign="center" />
      <GtkLabel label="Sign in with Google" />
    </GtkBox>
  );
}

function fieldRow(
  field: ProviderDefinition['fields'][number],
  values: ProviderValues,
  setValue: (id: ProviderFieldId, value: string) => void,
  error: string | undefined,
  onSubmit: () => void,
) {
  const value = values[field.id] ?? '';
  const common = {
    title: field.label,
    className: error ? 'error' : undefined,
    tooltipText: error,
    'data-field': field.id,
  };
  switch (field.kind) {
    case 'select': {
      const options = field.options ?? [];
      return (
        <AdwComboRow
          key={field.id}
          {...common}
          items={options.map((o) => o.label)}
          selected={Math.max(
            0,
            options.findIndex((o) => o.value === value),
          )}
          onSelected={(i) => {
            const option = options[i];
            if (option) setValue(field.id, option.value);
          }}
        />
      );
    }
    case 'password':
      return (
        <AdwPasswordEntryRow
          key={field.id}
          {...common}
          text={value}
          onChanged={(t) => setValue(field.id, t)}
          onEntryActivated={onSubmit}
        />
      );
    default:
      return (
        <AdwEntryRow
          key={field.id}
          {...common}
          text={value}
          inputPurpose={field.kind === 'url' ? 'url' : field.kind === 'totp' ? 'digits' : 'free-form'}
          onChanged={(t) => setValue(field.id, t)}
          onEntryActivated={onSubmit}
        />
      );
  }
}

/** Without accounts, the login is the window's page: the main menu, and a welcome above the providers. */
interface WelcomeProps {
  menu: GtkMenuModel;
}

/**
 * Signing in to an account: a provider, its form, and the browser for OAuth
 * providers. With `only`, just that provider's form and browser steps, without
 * header bars.
 */
export function LoginFlow({
  welcome,
  only,
  onGoogleDrive,
  onLoggedIn,
  onFailed,
}: {
  welcome?: WelcomeProps;
  only?: ProviderId;
  /** Google Drive was picked: GoogleDriveDialog sets it up. */
  onGoogleDrive?(): void;
  onLoggedIn(name: string): void;
  onFailed(error: ActionError): void;
}) {
  const alto = useAlto();
  const remoteNames = useAltoState((s) => s.remotes.map((r) => r.name));
  const logins = useAltoState((s) => s.logins);
  const [stack, setStack] = useState<string[]>(['providers']);
  const [providerId, setProviderId] = useState<ProviderId>(only ?? 'dropbox');
  const [name, setName] = useState(() => (only ? uniqueName(getProvider(only).label, remoteNames) : ''));
  const [values, setValues] = useState<ProviderValues>({});
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  // The accounts there were when the form opened: the one it adds mustn't count against its own name.
  const [takenNames, setTakenNames] = useState<string[]>(remoteNames);

  const provider = getProvider(providerId);
  const browser = signsInWithBrowser(providerId, values);
  // Partners of Jottacloud sign in on their own page, under their own name.
  const signInTo =
    provider.fields.find((f) => f.id === 'service')?.options?.find((o) => o.value === values.service)?.label ??
    provider.label;
  const google = providerId === 'gdrive';
  const validation = useMemo(
    () => validateLoginForm(providerId, name.trim(), values, takenNames),
    [providerId, name, values, takenNames],
  );
  const login = logins.find((l) => l.name === name.trim());

  // A browser login still going when the flow goes away (its dialog closed) is cancelled.
  const pending = useRef<string | null>(null);
  pending.current = login && ['starting', 'waiting', 'verifying'].includes(login.status) ? login.name : null;
  useEffect(
    () => () => {
      if (pending.current) void alto.cancelLogin(pending.current);
    },
    [alto],
  );

  const pick = (id: ProviderId) => {
    if (id === 'gdrive' && onGoogleDrive) return onGoogleDrive();
    const def = getProvider(id);
    setProviderId(id);
    setTakenNames(remoteNames);
    setName(uniqueName(def.label, remoteNames));
    setValues(Object.fromEntries(def.fields.filter((f) => f.defaultValue).map((f) => [f.id, f.defaultValue])));
    setShowAdvanced(false);
    setStack(['providers', 'form']);
  };

  const submit = async () => {
    if (!validation.valid || busy) return;
    setBusy(true);
    if (browser) setStack(['providers', 'form', 'browser']);
    const result = browser
      ? await alto.loginWithBrowser({ provider: providerId, name: name.trim(), values })
      : await alto.createRemote({ provider: providerId, name: name.trim(), values });
    setBusy(false);
    if (result.ok) {
      onLoggedIn(result.value.name);
      return;
    }
    if (browser) setStack(['providers', 'form']);
    if (result.error.code !== 'cancelled') {
      onFailed(result.error);
    }
  };

  // Fields aren't flagged until they're filled in; the first problem is also
  // spelled out below them.
  const nameError = name !== '' ? validation.errors.name : undefined;
  // A custom OAuth client's fields aren't flagged: their only problem is a
  // missing half, which isn't the filled-in half's fault. It's explained when
  // hovering the login button instead.
  const clientField = (f: ProviderDefinition['fields'][number]) => f.id === 'clientId' || f.id === 'clientSecret';
  const fieldErrors = provider.fields.map((f) =>
    !clientField(f) && (values[f.id] ?? '') !== '' ? validation.errors[f.id] : undefined,
  );
  const shownError = [nameError, ...fieldErrors].find(Boolean);
  const advancedError = provider.fields
    .map((f) => (clientField(f) ? validation.errors[f.id] : undefined))
    .find(Boolean);
  const rows = provider.fields.map((field, i) => ({ field, error: fieldErrors[i] }));
  const fieldRows = (advanced: boolean) =>
    rows
      .filter(({ field }) => !!field.advanced === advanced)
      .map(({ field, error }) =>
        fieldRow(field, values, (id, v) => setValues((current) => ({ ...current, [id]: v })), error, submit),
      );
  const advancedRows = fieldRows(true);
  const advancedHelp =
    provider.advancedHelp ??
    (provider.oauth && {
      title: 'Custom Client',
      description: 'Use your own OAuth client instead of Alto’s.',
      url: provider.oauth.customClientHelpUrl,
      linkLabel: 'Learn how to make one',
    });

  const formPage = (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={!only && <AdwHeaderBar titleWidget={<GtkWindowTitle title={provider.label} />} />}
      content={
        <GtkScrolledWindow hscrollbarPolicy="never" style={{ height: '100%' }}>
          <AdwClamp maximumSize={440}>
            <GtkBox orientation="vertical" spacing={24} valign="center" className="alto-dialog-content">
              <GtkBox orientation="vertical" spacing={12} halign="center">
                <ProviderAvatar provider={providerId} size={64} />
                <GtkLabel
                  className="dim-label"
                  wrap
                  justify="center"
                  label={
                    browser
                      ? `Alto will open your browser so you can sign in to ${signInTo}.`
                      : `Enter the details of your ${provider.label} account.`
                  }
                />
              </GtkBox>
              <AdwPreferencesGroup>
                <AdwEntryRow
                  title="Name"
                  text={name}
                  className={nameError ? 'error' : undefined}
                  tooltipText={nameError}
                  data-field="name"
                  onChanged={setName}
                  onEntryActivated={submit}
                />
                {fieldRows(false)}
              </AdwPreferencesGroup>
              {advancedRows.length > 0 && (
                <GtkBox orientation="vertical">
                  {/* Only the toggle: the fields go below it, so it can be centered over them. */}
                  <GtkExpander
                    halign="center"
                    labelWidget={<GtkLabel className="dim-label alto-advanced-label" label="Advanced" />}
                    expanded={showAdvanced}
                    onExpandedChanged={setShowAdvanced}
                    data-action="advanced"
                  />
                  {/* GtkExpander shows its child at once; a revealer slides the fields in and out. */}
                  <GtkRevealer revealChild={showAdvanced}>
                    <GtkBox orientation="vertical" className="alto-advanced-content">
                      {advancedHelp ? (
                        /*
                          TODO: Use AdwPreferencesGroup's own title and description once gtk-js
                          renders links in the description, as libadwaita does (gtk-js parses it as
                          plain Pango markup, which has no <a>, and shows nothing). Until then, the
                          header is drawn here: libadwaita's header is these two labels, 6px apart
                          and 12px above the rows.
                        */
                        <GtkBox orientation="vertical" spacing={12}>
                          <GtkBox orientation="vertical" spacing={6}>
                            <GtkLabel className="heading" xalign={0} wrap label={advancedHelp.title} />
                            <GtkLabel
                              className="body dimmed"
                              xalign={0}
                              wrap
                              useMarkup
                              label={`${advancedHelp.description} <a href="${advancedHelp.url}">${advancedHelp.linkLabel}</a>.`}
                              onActivateLink={(uri) => {
                                void host.openUrl(uri);
                                return true;
                              }}
                            />
                          </GtkBox>
                          <AdwPreferencesGroup>{advancedRows}</AdwPreferencesGroup>
                        </GtkBox>
                      ) : (
                        <AdwPreferencesGroup>{advancedRows}</AdwPreferencesGroup>
                      )}
                    </GtkBox>
                  </GtkRevealer>
                </GtkBox>
              )}
              {shownError && <GtkLabel className="caption error" wrap xalign={0} label={shownError} />}
              <GtkButton
                className={google ? 'pill' : 'pill suggested-action'}
                halign="center"
                disabled={!validation.valid || busy}
                tooltipText={advancedError}
                onClicked={submit}
                data-action="login"
              >
                <GtkBox spacing={6}>
                  {busy && <GtkSpinner spinning valign="center" />}
                  {google ? <GoogleSignIn /> : <GtkLabel label={busy ? 'Logging in…' : 'Log in'} />}
                </GtkBox>
              </GtkButton>
            </GtkBox>
          </AdwClamp>
        </GtkScrolledWindow>
      }
    />
  );

  const browserPage = (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={!only && <AdwHeaderBar showBackButton={false} titleWidget={<GtkWindowTitle title={provider.label} />} />}
      content={
        <AdwStatusPage
          title={`Authenticating to ${signInTo}…`}
          description={
            login?.status === 'verifying'
              ? 'Checking the connection…'
              : "Follow the link that opened in your browser, and come back once you've finished."
          }
        >
          <GtkBox orientation="vertical" spacing={12} halign="center">
            <GtkSpinner spinning halign="center" style={{ width: 32, height: 32 }} />
            {login?.authUrl &&
              (google ? (
                <GtkButton className="pill" halign="center" onClicked={() => void host.openUrl(login.authUrl!)}>
                  <GoogleSignIn />
                </GtkButton>
              ) : (
                <GtkButton
                  label="Open Link Again"
                  className="pill"
                  halign="center"
                  onClicked={() => void host.openUrl(login.authUrl!)}
                />
              ))}
            <GtkButton
              label="Cancel"
              className="pill"
              halign="center"
              onClicked={() => {
                if (login) void alto.cancelLogin(login.name);
              }}
            />
          </GtkBox>
        </AdwStatusPage>
      }
    />
  );

  if (only) return stack.includes('browser') ? browserPage : formPage;

  const providersPage = welcome ? (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={
        <AdwHeaderBar
          showTitle={false}
          end={
            <GtkMenuButton
              iconName="OpenMenu"
              hasFrame={false}
              primary
              menuModel={welcome.menu}
              tooltipText="Main Menu"
            />
          }
        />
      }
      content={
        <AdwPreferencesPage>
          <GtkBox orientation="vertical" spacing={12} halign="center">
            <GtkImage iconName="ComHunterwittenbornAlto" pixelSize={96} />
            <GtkBox orientation="vertical" spacing={6}>
              <GtkLabel className="title-1" label="Welcome to Alto" wrap justify="center" />
              <GtkLabel className="dim-label" label="Let's get set up." wrap justify="center" />
            </GtkBox>
          </GtkBox>
          <ProviderPicker bare onPick={pick} />
        </AdwPreferencesPage>
      }
    />
  ) : (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={<AdwHeaderBar titleWidget={<GtkWindowTitle title="Add Account" />} />}
      content={
        <AdwPreferencesPage>
          <ProviderPicker onPick={pick} />
        </AdwPreferencesPage>
      }
    />
  );

  return (
    <AdwNavigationView
      stack={stack}
      onStackChange={setStack}
      style={{ height: '100%' }}
      pages={[
        { tag: 'providers', title: welcome ? 'Alto' : 'Add Account', children: providersPage },
        { tag: 'form', title: provider.label, children: formPage },
        { tag: 'browser', title: provider.label, canPop: false, children: browserPage },
      ]}
    />
  );
}

interface LoginProps {
  onGoogleDrive(): void;
  onLoggedIn(name: string): void;
}

/** The login as the window's page, when there are no accounts yet. */
export function LoginPage({ menu, ...props }: LoginProps & { menu: GtkMenuModel }) {
  const [failure, setFailure] = useState<ActionError | null>(null);
  return (
    <>
      <LoginFlow welcome={{ menu }} {...props} onFailed={setFailure} />
      <ErrorDialog error={failure} onClose={() => setFailure(null)} />
    </>
  );
}

/** Adding another account. */
export function LoginDialog({
  visible,
  onClosed,
  ...props
}: LoginProps & {
  visible: boolean;
  onClosed(): void;
}) {
  // A fresh flow each time, once the dialog has animated out, so it doesn't navigate back while closing.
  const [flow, setFlow] = useState(0);
  const [failure, setFailure] = useState<ActionError | null>(null);
  return (
    <>
      <AdwDialog
        visible={visible}
        title="Add Account"
        contentWidth={440}
        contentHeight={620}
        onClosed={onClosed}
        onHidden={() => setFlow((n) => n + 1)}
      >
        <LoginFlow key={flow} {...props} onFailed={setFailure} />
      </AdwDialog>
      <ErrorDialog error={failure} onClose={() => setFailure(null)} />
    </>
  );
}
