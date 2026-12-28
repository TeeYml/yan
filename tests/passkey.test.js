import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { PasskeyKeypair, findCommonPublicKey } from '@mysten/sui/keypairs/passkey'; import { verifyPersonalMessageSignature } from '@mysten/sui/verify'; import { promise } from '../shared.js';
// A phone made of a few lines: it signs like a real passkey does
const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const phone = { async get(challenge) { const authenticatorData = Buffer.concat([crypto.createHash('sha256').update('localhost').digest(), Buffer.from([5, 0, 0, 0, 1])]), clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(challenge).toString('base64url'), origin: 'http://localhost:5190', crossOrigin: false })); return { response: { authenticatorData, clientDataJSON, signature: crypto.sign('sha256', Buffer.concat([authenticatorData, crypto.createHash('sha256').update(clientDataJSON).digest()]), privateKey) } }; } };
test('a passkey can say "this X account is me", and is found again on a new phone', async () => {
  const look = (n) => PasskeyKeypair.signAndRecover(phone, new TextEncoder().encode('find ' + n)), pk = findCommonPublicKey(await look(1), await look(2)), key = new PasskeyKeypair(pk.toRawBytes(), phone), wallet = pk.toSuiAddress();
  const text = new TextEncoder().encode(promise({ name: 'ann', id: '1' }, wallet, 'once')), { signature } = await key.signPersonalMessage(text);
  await verifyPersonalMessageSignature(text, signature, { address: wallet }); await assert.rejects(verifyPersonalMessageSignature(new TextEncoder().encode('something else'), signature, { address: wallet }));
});
