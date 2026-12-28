import { describe, expect, it } from "vitest";
import { isPage, pageCode } from "../src/page.ts";

const lines = (html: string) => (pageCode(html) ?? "").split("\n");

describe("pageCode", () => {
  it("keeps each line of script on its own line of the page, and nothing else", () => {
    const html = [
      "<!doctype html>",
      "<h1>function heading() {}</h1>",
      "<script>",
      "  function play() {",
      '    return "<b>";',
      "  }",
      "</script>",
      "<p>words</p>",
      '<script type="module">play();</script>',
    ].join("\n");
    const code = lines(html);
    expect(code).toHaveLength(9);
    expect(code.slice(0, 3)).toEqual(["", "", ""]);
    expect(code[3]).toBe("  function play() {");
    expect(code[4]).toBe('    return "<b>";');
    expect(code[7]).toBe("");
    expect(code[8]).toBe("play();;");
  });

  it("leaves out scripts from an address, data, templates and commented scripts", () => {
    expect(
      pageCode(
        [
          '<script src="app.js"></script>',
          '<script type="application/json">{"a": 1}</script>',
          '<script type="text/x-template"><b></b></script>',
          "<!-- <script>old();</script> -->",
          "<script> </script>",
        ].join("\n"),
      ),
    ).toBeNull();
    expect(pageCode("<p>only words</p>")).toBeNull();
  });

  it("reads Vue and Svelte components, and survives a page that stops halfway", () => {
    expect(
      lines('<template>\n</template>\n<script setup lang="ts">\nlet a = 1\n</script>'),
    ).toEqual(["", "", "", "let a = 1", ";"]);
    for (const html of ["<script", "<script>go()", "<!-- <script>", "<script>a</script"])
      expect(() => pageCode(html)).not.toThrow();
    expect(lines("<script>go()")).toEqual(["go()"]);
  });

  it("takes no longer for a page made to be slow", () => {
    const start = performance.now();
    pageCode("<script".repeat(60_000));
    pageCode("<!--".repeat(60_000));
    pageCode("<script></script>".repeat(30_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("knows pages by their ending", () => {
    expect(["a/b.html", "A.HTM", "x.vue", "x.svelte"].every(isPage)).toBe(true);
    expect(["a.js", "html", "x.html.ts"].some(isPage)).toBe(false);
  });
});
