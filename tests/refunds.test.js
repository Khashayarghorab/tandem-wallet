import test from 'node:test';
import assert from 'node:assert/strict';
import { netRefunds } from '../server/ai.js';

test('store names written a little differently still match', () => {
  const out = netRefunds([{ description: 'Rose Boutique', cents: 9000 }], [{ name: 'Rose Boutique Inc #12', cents: 1500 }]);
  assert.equal(out.cancelled, 1);
  assert.equal(out.items[0].cents, 7500);
});
test('the same brand with a different branch still matches', () => {
  const out = netRefunds([{ description: 'Shoe Hub Downtown', cents: 6000 }], [{ name: 'SHOE HUB online', cents: 6000 }]);
  assert.equal(out.cancelled, 1);
  assert.equal(out.items.length, 0);
});
test('statement returns cancel their purchase', () => {
  const items = [
    { description: 'Shoe Shop, Riverside', cents: 5000 },
    { description: 'Shoe Shop, online', cents: 4200 },
    { description: 'Web Store, online', cents: 9000 },
    { description: 'Web Store, online', cents: 9000 },
    { description: 'Maple Market, online', cents: 2500 },
  ];
  const out = netRefunds(items, [
    { name: 'Shoe Shop, Riverside', cents: 5000 },
    { name: 'Web Store', cents: 1500 },
    { name: 'Gift Corner, Lakeside', cents: 3000 },
  ]);
  assert.equal(out.cancelled, 2);
  assert.equal(out.cancelledCents, 6500);
  assert.deepEqual(out.left.map(x => x.name), ['Gift Corner, Lakeside']);
  assert.equal(out.items.length, 4);
  assert.equal(out.items.reduce((s, i) => s + i.cents, 0), 5000 + 4200 + 18000 + 2500 - 5000 - 1500);
});
