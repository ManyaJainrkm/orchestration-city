import { callable } from "rpc-kit";

function logged(target: unknown, key: string): void {
  void target;
  void key;
}

export class ChatAgent {
  @logged
  load(): number {
    return 1;
  }

  @callable()
  @logged
  async save(): Promise<number> {
    return this.load();
  }
}
