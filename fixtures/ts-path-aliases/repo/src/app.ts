import { slugify } from "@/lib/util";
import { missing } from "@/lib/nowhere";
import { z } from "@scope/pkg";

export function title(text: string): string {
  z();
  missing();
  return slugify(text);
}
