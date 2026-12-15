import { describe, expect, it } from "vitest";
import { start } from "./index.js";

describe("start", () => {
  it("starts", () => {
    expect(start()).toBe("started");
  });
  test.skip("later", () => {});
});
