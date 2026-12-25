import { type ProviderField, type ProviderId, PROVIDERS } from '@alto/core';
import { useLoginForm } from '@alto/react';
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
import { useState } from 'react';
import { ProviderAvatar } from '../providers';
import { host } from '../ui';
import { ErrorDialog } from './ErrorDialog';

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
  field: ProviderField,
  value: string,
  onChanged: (value: string) => void,
  error: string | undefined,
  onSubmit: () => void,
) {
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
            if (option) onChanged(option.value);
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
          onChanged={onChanged}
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
          onChanged={onChanged}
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
}: {
  welcome?: WelcomeProps;
  only?: ProviderId;
  /** Google Drive was picked: GoogleDriveDialog sets it up. */
  onGoogleDrive?(): void;
  onLoggedIn(name: string): void;
}) {
  const form = useLoginForm(only ?? 'dropbox', onLoggedIn);
  const { provider, name, values, browser, signInTo, login, busy, nameError, advancedHelp } = form;
  const [stack, setStack] = useState<string[]>(['providers']);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const google = provider.id === 'gdrive';

  const pick = (id: ProviderId) => {
    if (id === 'gdrive' && onGoogleDrive) return onGoogleDrive();
    form.open(id);
    setShowAdvanced(false);
    setStack(['providers', 'form']);
  };

  const submit = async () => {
    if (!form.valid || busy) return;
    if (browser) setStack(['providers', 'form', 'browser']);
    if (!(await form.submit())) setStack(['providers', 'form']);
  };

  // The first problem is also spelled out below the fields.
  const shownError = [nameError, ...provider.fields.map(form.fieldError)].find(Boolean);
  const fieldRows = (advanced: boolean) =>
    provider.fields
      .filter((field) => !!field.advanced === advanced)
      .map((field) =>
        fieldRow(field, values[field.id] ?? '', (v) => form.setValue(field.id, v), form.fieldError(field), submit),
      );
  const advancedRows = fieldRows(true);

  const formPage = (
    <AdwToolbarView
      style={{ height: '100%' }}
      topBars={!only && <AdwHeaderBar titleWidget={<GtkWindowTitle title={provider.label} />} />}
      content={
        <GtkScrolledWindow hscrollbarPolicy="never" style={{ height: '100%' }}>
          <AdwClamp maximumSize={440}>
            <GtkBox orientation="vertical" spacing={24} valign="center" className="alto-dialog-content">
              <GtkBox orientation="vertical" spacing={12} halign="center">
                <ProviderAvatar provider={provider.id} size={64} />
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
                  onChanged={form.setName}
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
                disabled={!form.valid || busy}
                tooltipText={form.clientError}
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
            <GtkButton label="Cancel" className="pill" halign="center" onClicked={form.cancel} />
          </GtkBox>
        </AdwStatusPage>
      }
    />
  );

  const errorDialog = <ErrorDialog error={form.failure} onClose={form.clearFailure} />;
  if (only) {
    return (
      <>
        {stack.includes('browser') ? browserPage : formPage}
        {errorDialog}
      </>
    );
  }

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
    <>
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
      {errorDialog}
    </>
  );
}

interface LoginProps {
  onGoogleDrive(): void;
  onLoggedIn(name: string): void;
}

/** The login as the window's page, when there are no accounts yet. */
export function LoginPage({ menu, ...props }: LoginProps & { menu: GtkMenuModel }) {
  return <LoginFlow welcome={{ menu }} {...props} />;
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
  return (
    <AdwDialog
      visible={visible}
      title="Add Account"
      contentWidth={440}
      contentHeight={620}
      onClosed={onClosed}
      onHidden={() => setFlow((n) => n + 1)}
    >
      <LoginFlow key={flow} {...props} />
    </AdwDialog>
  );
}
