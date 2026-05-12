export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// Map current IPD against the baseline IPD onto a normalized 0..1 distance,
// where 0.5 is the calibrated baseline. Logarithmic mapping so that doubling
// or halving the IPD lands symmetrically on the bar.
export function ipdToDistance(ipd, baseline) {
  if (!baseline || ipd <= 0) return 0.5;
  const ratio = ipd / baseline;
  const d = 0.5 + 0.5 * Math.log2(ratio);
  return Math.max(0, Math.min(1, d));
}

export function zoneFor(distance) {
  if (distance >= 0.8) return 'INTIMATE';
  if (distance >= 0.6) return 'CLOSE';
  if (distance >= 0.4) return 'NEUTRAL';
  if (distance >= 0.2) return 'FAR';
  return 'DISTANT';
}
