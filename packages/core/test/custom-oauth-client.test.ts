import { describe, expect, it } from 'vitest';
import { answerConfigQuestion, buildRemoteConfig, getProvider, PROVIDERS } from '../src/providers.ts';
import { validateLoginForm } from '../src/validation.ts';

describe('custom OAuth clients', () => {
  it("uses Alto's own client by default", () => {
    const { parameters } = buildRemoteConfig('gdrive', {});
    expect(parameters.client_id).toBe(getProvider('gdrive').oauth!.clientId);
    expect(parameters.client_secret).toBe(getProvider('gdrive').oauth!.clientSecret);
  });

  it('uses the client given in the form', () => {
    const { parameters } = buildRemoteConfig('dropbox', { clientId: ' my-id ', clientSecret: 'my-secret' });
    expect(parameters).toMatchObject({ client_id: 'my-id', client_secret: 'my-secret' });
  });

  it('needs both the client ID and secret, or neither', () => {
    const validate = (values: Record<string, string>) => validateLoginForm('gdrive', 'Drive', values, []);
    expect(validate({}).valid).toBe(true);
    expect(validate({ clientId: 'id', clientSecret: 'secret' }).valid).toBe(true);
    expect(validate({ clientId: 'id' }).errors).toHaveProperty('clientId');
    expect(validate({ clientSecret: 'secret' }).errors).toHaveProperty('clientSecret');
  });
});

describe('OneDrive', () => {
  it("uses Alto's own client by default, without SharePoint site access", () => {
    const { type, parameters } = buildRemoteConfig('onedrive', {});
    expect(type).toBe('onedrive');
    expect(parameters.client_id).toBe(getProvider('onedrive').oauth!.clientId);
    expect(parameters.client_secret).toBe(getProvider('onedrive').oauth!.clientSecret);
    expect(parameters.disable_site_permission).toBe('true');
  });

  it('uses the client given in the form', () => {
    const { parameters } = buildRemoteConfig('onedrive', { clientId: 'my-id', clientSecret: 'my-secret' });
    expect(parameters).toMatchObject({ client_id: 'my-id', client_secret: 'my-secret' });
  });
});

describe("answering rclone's config questions", () => {
  it('takes the default', () => {
    expect(answerConfigQuestion({ Name: 'config_is_local', Default: true })).toBe('true');
    expect(answerConfigQuestion(null)).toBe('');
  });

  it("picks a personal OneDrive's own drive over hidden b! libraries (#315)", () => {
    const Examples = [
      { Value: 'b!fITGZhs3xUOTrdd', Help: 'C022FB8E-9907-45F9-BF47-A403283F090E (personal)' },
      { Value: 'b!fITGZhs3xUOTrde', Help: 'ODCMetadataArchive (personal)' },
      { Value: '33B76993DA5401B8', Help: 'OneDrive (personal)' },
    ];
    expect(answerConfigQuestion({ Name: 'config_driveid', Default: Examples[0].Value, Examples })).toBe(
      '33B76993DA5401B8',
    );
  });

  it('keeps the default when every drive is a b! one (OneDrive for Business)', () => {
    const Examples = [{ Value: 'b!business', Help: 'OneDrive (business)' }];
    expect(answerConfigQuestion({ Name: 'config_driveid', Default: 'b!business', Examples })).toBe('b!business');
  });
});

describe('browser logins', () => {
  it("list the questions rclone's config asks", () => {
    for (const provider of PROVIDERS.filter((p) => p.auth === 'oauth')) {
      expect(provider.configQuestions, provider.id).toContain('config_is_local');
    }
  });
});
