/** Entry points in the languages read by the shared table (docs/analyzer-rules.md section 10). */
import type { Node } from "web-tree-sitter";
import type { ENTRY_RULES } from "@orchestration-city/schema";
import { isTestPath } from "./filter.ts";
import { annotationsOf, type GeneralFamily } from "./general.ts";
import type { SourceFile, Sym } from "./symbols.ts";

type Add = (s: Sym, r: keyof typeof ENTRY_RULES) => void;

const ROUTES =
  /^((Get|Post|Put|Patch|Delete|Request)Mapping|Http(Get|Post|Put|Patch|Delete)|Route|get|post|put|patch|delete|GET|POST|PUT|PATCH|DELETE)$/;
const TESTS =
  /^(Test|ParameterizedTest|RepeatedTest|TestCase|TestMethod|UnityTest|Fact|Theory|test|rstest)$/;
const SCREEN =
  /^(onCreate|onCreateView|onViewCreated|onStart|onResume|onReceive|onStartCommand|onBind)$/;
const SCREEN_BASE = /(Activity|Fragment|Application|Service|Receiver|ViewHolder|Adapter)\b/;
const GAME =
  /^(Awake|Start|Update|FixedUpdate|LateUpdate|OnEnable|OnDisable|OnDestroy|OnGUI|On(Trigger|Collision|Mouse)\w+)$/;

/** The part of a definition before its body: its modifiers and what it extends. */
function headOf(node: Node): string {
  const body = node.childForFieldName("body") ?? node.namedChildren.at(-1) ?? null;
  const end = body && body.startIndex > node.startIndex ? body.startIndex : node.endIndex;
  return node.text.slice(0, Math.min(600, end - node.startIndex));
}

export function generalRules(file: SourceFile, add: Add): void {
  const family = file.family as GeneralFamily;
  const { path } = file;
  const name = path.slice(path.lastIndexOf("/") + 1);
  const inTests = isTestPath(path);
  if (family === "php" && name === "index.php") add(file.module, "index-script");
  if (family === "ruby" && /(^|\/)(bin|exe)\//.test(path)) add(file.module, "index-script");
  const controller =
    (family === "ruby" && /(^|\/)controllers\/.*_controller\.rb$/.test(path)) ||
    (family === "php" && /Controller\.php$/.test(name));

  for (const sym of file.symbols) {
    if (sym.kind === "module" || sym.kind === "class") continue;
    const base = sym.base?.slice(sym.base.lastIndexOf(".") + 1) ?? null;
    const topLevel = sym.parent?.kind === "module";
    if (base === null) {
      const rule = rubyBlock(sym, family, inTests) ?? goHandler(sym, family);
      if (rule) add(sym, rule);
      continue;
    }

    if (family === "java" || family === "csharp") {
      if (/^main$/i.test(base) && /\bstatic\b/.test(headOf(sym.node))) add(sym, "main-function");
    } else if (topLevel && base === "main" && sym.kind === "function") {
      if (family === "kotlin" || family === "rust" || family === "c") add(sym, "main-function");
      if (family === "go" && /^\s*package\s+main\b/m.test(packageLine(file)))
        add(sym, "main-function");
    }
    if (topLevel && path.endsWith(".ino") && /^(setup|loop)$/.test(base)) add(sym, "main-function");

    if (family === "java" || family === "kotlin" || family === "csharp" || family === "rust") {
      const annotations = annotationsOf(sym.node);
      if (annotations.some((a) => ROUTES.test(a))) add(sym, "route-annotation");
      if (annotations.some((a) => TESTS.test(a))) add(sym, "test-annotation");
      const base_ = sym.parent?.kind === "class" ? headOf(sym.parent.node) : "";
      const screen = SCREEN.test(base) && SCREEN_BASE.test(base_);
      if (annotations.includes("Composable") || screen) add(sym, "app-screen");
      if (family === "csharp" && GAME.test(base) && /\bMonoBehaviour\b/.test(base_))
        add(sym, "game-message");
    }
    if (family === "go" && inTests && topLevel && /^(Test|Benchmark|Example)/.test(base))
      add(sym, "test-function");
    if ((family === "php" || family === "ruby") && inTests && /^test/.test(base))
      add(sym, "test-function");
    if (controller && sym.kind === "method" && !/^(__|initialize$)/.test(base))
      add(sym, "controller-action");
  }
}

const packageLine = (file: SourceFile) =>
  file.root.namedChildren.find((c) => c.type === "package_clause")?.text ?? "";

const firstText = (args: Node | null) => {
  const first = args?.namedChildren[0];
  return first && /string/.test(first.type) ? first.text.replace(/^["'`]/, "") : null;
};

/** `it "saves" do ... end` in a spec, and `get "/path" do ... end` in a small web server. */
function rubyBlock(sym: Sym, family: GeneralFamily, inTests: boolean) {
  const call = sym.node.parent;
  if (family !== "ruby" || call?.type !== "call") return null;
  if (call.childForFieldName("receiver")) return null;
  const method = call.childForFieldName("method")?.text ?? "";
  if (inTests && /^(it|test|specify|scenario)$/.test(method)) return "test-function";
  const route = /^(get|post|put|patch|delete)$/.test(method);
  return route && firstText(call.childForFieldName("arguments"))?.startsWith("/")
    ? "route-handler"
    : null;
}

/** `mux.HandleFunc("/path", func(w, r) { ... })`: the function written in the call. */
function goHandler(sym: Sym, family: GeneralFamily) {
  const args = sym.node.parent;
  if (family !== "go" || args?.type !== "argument_list") return null;
  return firstText(args)?.startsWith("/") ? "route-handler" : null;
}
