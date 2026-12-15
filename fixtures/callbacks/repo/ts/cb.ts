function onTick(): number {
  return 1;
}

function double(x: number): number {
  return x * 2;
}

export function schedule(items: number[]): number[] {
  setTimeout(onTick, 1000);
  const handlers = { tick: onTick };
  register({ double, handlers });
  return items.map(double).filter((x) => x > 2);
}

function register(table: object): void {
  console.info(table);
}
