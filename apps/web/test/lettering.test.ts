import { describe, expect, it } from "vitest";
import {
  BOARD_PIXEL,
  boardSize,
  boardText,
  directoryBoard,
  nameBoard,
  plateLines,
} from "../src/city/lettering.ts";
import { PALETTE } from "../src/city/palette.ts";

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

describe("name boards", () => {
  it("writes repo names in capitals, keeping digits and - _ .", () => {
    expect(boardText("cse543-fraud_detection.v2")).toBe("CSE543-FRAUD_DETECTION.V2");
    expect(boardText("Sage+Project")).toBe("SAGE PROJECT");
  });

  it("is as wide as its letters, every pixel solid, in only the ink and ground colours", () => {
    const board = nameBoard("agentic-ai");
    expect(board.width).toBe(10 * 6 - 1 + 6);
    expect(board.height).toBe(13);
    expect(boardSize("agentic-ai")).toEqual([
      board.width * BOARD_PIXEL,
      board.height * BOARD_PIXEL,
    ]);
    const colours = new Set<string>();
    for (let i = 0; i < board.data.length; i += 4) {
      expect(board.data[i + 3]).toBe(255);
      colours.add([...board.data.subarray(i, i + 3)].join(","));
    }
    expect([...colours].sort()).toEqual(
      [rgb(PALETTE.gold), rgb(PALETTE.dark)].map((c) => c.join(",")).sort(),
    );
  });

  it("draws different names differently, and the same name the same", () => {
    expect(nameBoard("harmoneyes").data).toEqual(nameBoard("harmoneyes").data);
    expect(nameBoard("harmoneyes").data).not.toEqual(nameBoard("harmoneyez").data);
  });
});

describe("directory boards", () => {
  it("wraps a long name at its hyphens without losing a letter", () => {
    const lines = plateLines("CSE535-Project1-ContextMonitor", 16);
    expect(lines).toEqual(["CSE535-PROJECT1-", "CONTEXTMONITOR"]);
    expect(plateLines("abcdefghijklmnopqrstu", 8)).toEqual(["ABCDEFGH", "IJKLMNOP", "QRSTU"]);
    expect(plateLines("setu", 16)).toEqual(["SETU"]);
    expect(plateLines("LogisticRegression-Fairness", 16)).toEqual([
      "LOGISTIC",
      "REGRESSION-",
      "FAIRNESS",
    ]);
    expect(plateLines("UPYOG-Setup-DevOps", 16)).toEqual(["UPYOG-SETUP-", "DEVOPS"]);
    expect(plateLines("NIUA-frontend", 16)).toEqual(["NIUA-FRONTEND"]);
    for (const l of plateLines("UPYOG-Setup-DevOps_x.y", 6))
      expect(l.length).toBeLessThanOrEqual(6);
    expect(plateLines("UPYOG-Setup-DevOps_x.y", 6).join("")).toBe("UPYOG-SETUP-DEVOPS_X.Y");
  });

  it("stacks a title plate and one plate per line on its backing", () => {
    const one = nameBoard("SETU");
    const board = directoryBoard("Rooms", ["setu", "CSE535-Project1-ContextMonitor"], 16);
    const lines = 1 + 1 + 2;
    expect(board.height).toBe(lines * (one.height + 2) + 2);
    expect(board.width).toBe(nameBoard("CSE535-PROJECT1-").width + 4);
    expect(board.data.length).toBe(board.width * board.height * 4);
  });
});
