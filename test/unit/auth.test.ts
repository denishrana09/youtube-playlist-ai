import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAccessToken, getAccount, signOut } from '../../src/background/auth.ts';
import { SignedOutError } from '../../src/messages.ts';
import { installFakes, signInAs, storage } from './fakes.ts';

test('a valid token is used without contacting Google', async () => {
  const sent = installFakes(() => ({}));
  signInAs('Me');
  assert.equal(await getAccessToken(), 'old-token');
  assert.equal(sent.length, 0);
});

test('an expired token is renewed and stored, keeping the refresh token', async () => {
  installFakes(() => ({ body: { access_token: 'new-token', expires_in: 3600 } }));
  signInAs('Me', -1);
  assert.equal(await getAccessToken(), 'new-token');
  const session = storage.session as { accessToken: string; refreshToken: string };
  assert.equal(session.accessToken, 'new-token');
  assert.equal(session.refreshToken, 'refresh-token');
});

test('a revoked sign-in signs the user out', async () => {
  installFakes(() => ({ status: 400, body: { error: 'invalid_grant' } }));
  signInAs('Me', -1);
  await assert.rejects(getAccessToken(), SignedOutError);
  assert.equal(await getAccount(), null);
});

test('a temporary Google failure keeps the user signed in', async () => {
  installFakes(() => ({ status: 503 }));
  signInAs('Me', -1);
  await assert.rejects(getAccessToken(), /sign-in failed: 503/);
  assert.equal((await getAccount())?.title, 'Me');
});

test('signing out forgets the tokens and revokes them at Google', async () => {
  const sent = installFakes(() => ({}));
  signInAs('Me');
  await signOut();
  assert.equal(storage.session, undefined);
  assert.equal(sent[0]?.url.pathname, '/revoke');
  assert.equal(sent[0]?.body, 'token=refresh-token');
});
