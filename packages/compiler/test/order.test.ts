import { describe, expect, it } from "vitest";
import { readingOrder } from "../src/order.ts";
import { buildIR } from "./build-ir.ts";

const names = (ir: Parameters<typeof readingOrder>[0]) =>
  readingOrder(ir).map((p) => `${p.id.split("::")[1] ?? ""} ${p.reach}`);

describe("reading order", () => {
  it("starts from entry points by kind, walking one entry point at a time", () => {
    const ir = buildIR({
      files: {
        "app.py": [{ q: "route" }, { q: "worker" }, { q: "test_x" }, { q: "a" }, { q: "b" }],
      },
      calls: [
        ["app.py::route", "app.py::a"],
        ["app.py::worker", "app.py::b"],
      ],
      entries: [
        ["app.py::test_x", "py-test-function"],
        ["app.py::route", "py-route-decorator"],
        ["app.py::worker", "py-main-function"],
      ],
    });
    // script (worker) before route before test; each entry's callees before the next entry.
    expect(names(ir)).toEqual([
      "worker entry",
      "b resolved",
      "route entry",
      "a resolved",
      "test_x entry",
    ]);
  });

  it("follows resolved calls before inferred ones, each by ID, breadth first", () => {
    const ir = buildIR({
      files: {
        "m.py": [{ q: "main" }, { q: "z" }, { q: "y" }, { q: "x" }, { q: "deep" }],
      },
      calls: [
        ["m.py::main", ["m.py::x", "m.py::y"]],
        ["m.py::main", "m.py::z"],
        ["m.py::z", "m.py::deep"],
      ],
      entries: [["m.py::main", "py-main-function"]],
    });
    expect(names(ir)).toEqual([
      "main entry",
      "z resolved",
      "x inferred",
      "y inferred",
      "deep resolved",
    ]);
  });

  it("folds anonymous functions into their named parent, but not top-level ones", () => {
    const ir = buildIR({
      files: {
        "m.py": [
          { q: "main", lines: 3, branches: 1, nesting: 1 },
          { q: "main/<anon:1>", lines: 4, branches: 2, loops: 1, nesting: 2, owner: 0 },
          { q: "<anon:1>", lines: 2 },
          { q: "helper" },
        ],
      },
      calls: [["m.py::main/<anon:1>", "m.py::helper"]],
      entries: [
        ["m.py::main", "py-main-function"],
        ["m.py::<anon:1>", "py-main-function"],
      ],
    });
    const order = readingOrder(ir);
    expect(order.map((p) => p.id.split("::")[1])).toEqual(["<anon:1>", "main", "helper"]);
    const main = order.find((p) => p.id.endsWith("::main"));
    expect(main).toMatchObject({ lines: 7, branches: 3, loops: 1, maxNesting: 2, ownerLines: 3 });
    // 3 of 7 lines is not a majority: the folded function plays as accompaniment.
    expect(main?.melody).toBe(false);
  });

  it("starts again from unreferenced code, then from unreached cycles", () => {
    const ir = buildIR({
      files: {
        "m.py": [{ q: "main" }, { q: "orphan" }, { q: "used" }, { q: "ping" }, { q: "pong" }],
      },
      calls: [
        ["m.py::orphan", "m.py::used"],
        ["m.py::ping", "m.py::pong"],
        ["m.py::pong", "m.py::ping"],
      ],
      entries: [["m.py::main", "py-main-function"]],
    });
    expect(names(ir)).toEqual([
      "main entry",
      "orphan unreferenced",
      "used resolved",
      "ping resolved",
      "pong resolved",
    ]);
    const order = readingOrder(ir);
    expect(order.filter((p) => p.inCycle).map((p) => p.id.split("::")[1])).toEqual([
      "ping",
      "pong",
    ]);
    expect(order.filter((p) => !p.melody).map((p) => p.id.split("::")[1])).toEqual(["orphan"]);
  });

  it("marks self calls, and the methods of an entry class as entry points", () => {
    const ir = buildIR({
      files: {
        "w.py": [{ q: "Agent", kind: "class" }, { q: "Agent/fetch" }, { q: "walk" }],
      },
      calls: [["w.py::walk", "w.py::walk"]],
      entries: [["w.py::Agent", "js-durable-object"]],
    });
    const order = readingOrder(ir);
    expect(names(ir)).toEqual(["Agent/fetch entry", "walk unreferenced"]);
    expect(order[1]?.callsItself).toBe(true);
  });

  it("gives the melody only to the owner's own, non-template code", () => {
    const ir = buildIR({
      files: {
        "m.py": [
          { q: "main", lines: 4 },
          { q: "mine", lines: 4, owner: 3 },
          { q: "half", lines: 4, owner: 2 },
          { q: "starter", lines: 4, template: true },
        ],
      },
      calls: [
        ["m.py::main", "m.py::half"],
        ["m.py::main", "m.py::mine"],
        ["m.py::main", "m.py::starter"],
      ],
      entries: [["m.py::main", "py-main-function"]],
    });
    expect(readingOrder(ir).map((p) => `${p.id.split("::")[1] ?? ""} ${p.melody}`)).toEqual([
      "main true",
      "half false",
      "mine true",
      "starter false",
    ]);
  });
});
