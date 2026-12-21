import assert from 'node:assert/strict';

/** Every player is dealt the same mix: even for the first 12 rolls, then with extra 5s and 6s. */
export function assertFairDice(counts, label) {
  const rolls = counts.reduce((a, b) => a + b, 0);
  const even = Math.min(rolls, 12) / 6;
  const rest = Math.max(0, rolls - 12) / 24;
  counts.forEach((count, i) => {
    const expected = even + rest * [3, 3, 4, 4, 5, 5][i];
    assert.ok(Math.abs(count - expected) <= 4, `${label} drifted on ${i + 1}: ${counts}`);
  });
}
