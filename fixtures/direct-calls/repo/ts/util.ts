import { homedir } from "node:os";

export function readName(): string {
  return homedir();
}
