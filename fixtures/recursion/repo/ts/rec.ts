export function factorial(n: number): number {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}

export const isEven = (n: number): boolean => (n === 0 ? true : isOdd(n - 1));

export function isOdd(n: number): boolean {
  return n === 0 ? false : isEven(n - 1);
}
