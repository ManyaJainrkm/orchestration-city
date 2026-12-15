export function setup(): number[] {
  const run = () => 1;
  return [1, 2].map((n) => n + run());
}
