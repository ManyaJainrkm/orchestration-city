export function classify(items: number[]): string[] {
  const result: string[] = [];
  for (let item of items) {
    if (item < 0) {
      result.push("neg");
    } else if (item === 0) {
      result.push("zero");
    } else {
      while (item > 10) {
        item -= 10;
      }
      result.push("pos");
    }
  }
  return result;
}

export function safeDiv(a: number, b: number): number | null {
  try {
    return a / b;
  } catch {
    return null;
  }
}

export function label(code: number): string {
  switch (code) {
    case 200:
      return "ok";
    case 404:
      return "missing";
    default:
      return "other";
  }
}

export function countDown(n: number): number {
  let steps = 0;
  do {
    steps += n > 5 ? 2 : 1;
    n--;
  } while (n > 0);
  for (const key in { a: 1 }) steps += key.length;
  return steps;
}
