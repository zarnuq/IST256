// node tests/build-rules.js  (no server needed)
const assert = require('assert');
const { STEPS, specs, problems, blocker } = require('../public/js/build-rules.js');
const catalog = require('../public/data/products.json');
const get = function (id) { return catalog.find(function (p) { return p.id === id; }); };

assert.deepStrictEqual(specs(get('PRIME-X870-P-WIFI')), { socket: 'AM5', ddr: 'DDR5', watts: 0 });
assert.deepStrictEqual(specs(get('PRIME-B550M-A-WIFI-II')), { socket: 'AM4', ddr: 'DDR4', watts: 0 });
assert.strictEqual(specs(get('BX80768285K')).socket, 'LGA1851');
assert.strictEqual(specs(get('rtx-5090-black-oc')).watts, 575);
assert.strictEqual(specs(get('CP-9020336-NA')).watts, 850);

// every step has products
STEPS.forEach(function (s) { assert(catalog.some(function (p) { return p.category === s.category; }), s.category); });

const board = get('PRIME-X870-P-WIFI');
assert.strictEqual(problems({ motherboard: board, cpu: get('AMD-100-000001404') }).length, 0);
assert.strictEqual(problems({ motherboard: board, cpu: get('BX80768285K') })[0].message, 'CPU is LGA1851, board is AM5');
assert.strictEqual(problems({ gpu: get('rtx-5090-black-oc'), psu: get('CP-9020336-NA') }).length, 1); // 875 > 850
assert.strictEqual(problems({ gpu: get('rtx-5090-black-oc'), psu: get('CP-9020297-NA') }).length, 0); // 1000 W

// the AM4 board has no AM4 cpu or DDR4 memory in the catalog, so it's a dead end
assert.strictEqual(blocker('motherboard', get('PRIME-B550M-A-WIFI-II'), {}, catalog), 'No compatible cpu in stock');
assert.strictEqual(blocker('motherboard', board, {}, catalog), '');
assert.strictEqual(blocker('cpu', get('BX80768285K'), {}, catalog), 'No compatible motherboard in stock');
assert.strictEqual(blocker('cpu', get('BX80768285K'), { motherboard: board }, catalog), 'CPU is LGA1851, board is AM5');
assert.strictEqual(blocker('psu', get('CP-9020295-NA'), { gpu: get('rtx-5080-white-oc') }, catalog), ''); // 660 <= 750

console.log('build rules: all passed');
