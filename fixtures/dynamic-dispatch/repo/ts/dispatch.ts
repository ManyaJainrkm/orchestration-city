export class FileStore {
  save(item: string): string {
    return this.write(item);
  }

  write(item: string): string {
    return item;
  }
}

export class DbStore {
  save(item: string): string {
    return item;
  }
}

type Store = { save(item: string): string };

export async function persist(store: Store, item: string, action: string): Promise<unknown> {
  store.save(item);
  const table: Record<string, (x: string) => string> = { save: (x) => x };
  table[action]?.(item);
  const mod = await import(`./plugins/${action}.js`);
  return mod;
}
