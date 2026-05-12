export class MovingAverage {
  constructor(size = 10) {
    this.size = size;
    this.values = [];
  }

  add(v) {
    this.values.push(v);
    if (this.values.length > this.size) this.values.shift();
    return this.mean();
  }

  mean() {
    if (this.values.length === 0) return 0;
    let sum = 0;
    for (const v of this.values) sum += v;
    return sum / this.values.length;
  }

  reset() {
    this.values = [];
  }
}
