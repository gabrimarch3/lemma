import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig, ConfigError } from '../src/config.ts';
import { hashPassword, randomId, Signer, verifyPassword } from '../src/lib/crypto.ts';
import { pickLanguage, render, t } from '../src/lib/i18n.ts';
import { deviceLabel } from '../src/lib/user-agent.ts';
import { decodeNumber, encodeCode, formatThousands } from '../src/modules/performer/sessions.ts';

test('codice di sessione: andata e ritorno, errori di battitura rifiutati', () => {
  for (const code of ['000000', '123456', '999999', '048213']) {
    const n = encodeCode(code);
    assert.equal(n.length, 8);
    assert.equal(decodeNumber(formatThousands(n)), code);
  }
  const n = encodeCode('123456');
  const swapped = n.slice(0, 2) + n[3] + n[2] + n.slice(4);
  if (swapped !== n) assert.equal(decodeNumber(swapped), null);
  assert.equal(decodeNumber(n.slice(0, 7) + ((Number(n[7]) + 1) % 10)), null);
  assert.equal(decodeNumber('12'), null);
});

test('Signer: scopo, scadenza del legame e manomissioni', () => {
  const s = new Signer(randomId(32));
  const tok = s.sign('l', ['a', 'b'], 'hash1');
  assert.deepEqual(s.verify('l', tok, 2, 'hash1'), ['a', 'b']);
  assert.equal(s.verify('r', tok, 2, 'hash1'), null, 'scopo diverso');
  assert.equal(s.verify('l', tok, 2, 'hash2'), null, 'password cambiata');
  assert.equal(s.verify('l', tok + 'x', 2, 'hash1'), null);
  assert.equal(new Signer(randomId(32)).verify('l', tok, 2, 'hash1'), null);
  assert.equal(s.verify('l', undefined, 2), null);
});

test('password: hash e verifica', async () => {
  const pw = randomId();
  const h = await hashPassword(pw);
  assert.ok(await verifyPassword(pw, h));
  assert.ok(!(await verifyPassword('sbagliata', h)));
});

test('i18n: lingua, parametri ed escape', () => {
  assert.equal(pickLanguage('xx', undefined, 'fr-FR'), 'it');
  assert.equal(t('it', 'chiave.inesistente'), 'chiave.inesistente');
  const out = render('<p>{{NAME}}</p>', 'it', { NAME: '&lt;b&gt;' });
  assert.equal(out, '<p>&lt;b&gt;</p>');
});

test('etichetta del dispositivo', () => {
  assert.match(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'), /iPhone/);
  assert.match(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36'), /Android/);
});

test('configurazione: variabili obbligatorie e normalizzazione', () => {
  assert.throws(() => loadConfig({}), ConfigError);
  const c = loadConfig({ DATABASE_URL: 'postgres://x', LEMMA_CONTACT: 'a@b.c', APP_HOST: 'https://Lemma.Example.com/', PUBLIC_URL: 'https://w.example.com/' });
  assert.equal(c.appHost, 'lemma.example.com');
  assert.equal(c.publicUrl, 'https://w.example.com');
  assert.throws(() => loadConfig({ DATABASE_URL: 'x', LEMMA_CONTACT: 'y', VAPID_PUBLIC_KEY: 'k' }), ConfigError);
});
