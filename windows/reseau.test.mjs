import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adresseLocale } from './reseau.mjs';

const v4 = (address, internal = false) => ({ family: 'IPv4', address, internal });

test('préfère la vraie carte réseau aux cartes virtuelles', () => {
  assert.equal(
    adresseLocale({
      'vEthernet (WSL)': [v4('172.28.16.1')],
      'VirtualBox Host-Only': [v4('192.168.56.1')],
      'Wi-Fi': [{ family: 'IPv6', address: 'fe80::1', internal: false }, v4('192.168.1.42')],
      'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
    }),
    '192.168.1.42',
  );
});
test('accepte un réseau en 10.x, même avec un nom de carte inconnu', () => {
  assert.equal(adresseLocale({ 'Connexion au réseau local': [v4('10.0.0.7')] }), '10.0.0.7');
});
test('refuse une adresse publique, automatique ou absente', () => {
  assert.equal(adresseLocale({ Ethernet: [v4('169.254.3.4')], Autre: [v4('82.1.2.3')] }), null);
  assert.equal(adresseLocale({}), null);
});
