function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) throw new Error("median of empty sequence");
  const mid = Math.floor(n / 2);
  return s[mid];
}

module.exports = { median };
