import { greet } from "./helpers";
import * as util from "./util.js";

export function run(): string {
  const name = util.readName();
  const message = greet(name);
  console.log(message);
  return shout(message);
}

function shout(text: string): string {
  return text.toUpperCase();
}
