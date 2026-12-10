// Prints the hash of a TBX-... activate key for HASHES in ../shared/gate.js.
//
//   node gate-hash.js TBX-XXXX-XXXX-XXXX-XXXX     hash of a key you chose
//   node gate-hash.js --new                       makes a new random key and prints its hash
//
// Only the hash goes into the repo (it is public): never write the key itself into a file.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

let key = process.argv[2];
if (!key) { console.error('Usage: node gate-hash.js TBX-XXXX-XXXX-XXXX-XXXX | --new'); process.exit(1); }
if (key === '--new') {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I, easy to read
  const group = () => Array.from(crypto.randomBytes(4), (b) => A[b % A.length]).join('');
  key = ['TBX', group(), group(), group(), group()].join('-');
  console.log('New key: ' + key + '   (put it in the bonus delivery, not in a file here)');
}
const file = path.join(__dirname, '..', 'shared', 'gate.js');
const sandbox = { globalThis: {} };
sandbox.window = sandbox.globalThis;
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
console.log('Hash: ' + sandbox.window.TBXGate.hashKey(key));
console.log('Add it to HASHES in apps/tanteibox/shared/gate.js.');
