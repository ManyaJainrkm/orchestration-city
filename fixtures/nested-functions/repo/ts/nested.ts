export function outer(values: number[]): number[] {
  function inner(v: number): number {
    return v * 2;
  }
  const scale = (v: number) => inner(v) + 1;
  return values.map((v) => scale(v));
}

export class Counter {
  count = 0;
  step = 1;

  bump(): number {
    const add = (n: number) => this.count + n;
    this.count = add(this.step);
    return this.count;
  }

  get value(): number {
    return this.count;
  }

  set value(v: number) {
    this.count = v;
  }

  #reset(): void {
    this.count = 0;
  }
}

export default {
  handlers: { start: () => 1, stop: function () { return 0; } },
};
