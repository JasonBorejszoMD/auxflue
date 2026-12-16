const assert = require("node:assert");
const { median } = require("../src/median");

assert.strictEqual(median([3, 1, 2]), 2, "odd length");
assert.strictEqual(median([1, 2, 3, 4]), 2.5, "even length");
assert.strictEqual(median([7]), 7, "single value");
assert.throws(() => median([]), /empty/, "empty input");
console.log("all tests passed");
