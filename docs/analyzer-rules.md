# Analyzer rules

How the analyzer turns a repo into the codebase IR (`packages/schema/src/ir.ts`, D20). Every rule here is pinned down by at least one fixture in `fixtures/`. When a rule changes, the fixture changes in the same commit.

The analyzer reads static structure only. It never runs, imports or installs anything from a repo.

## 1. Files

Every file in the tree is listed once, sorted by path.

1. **Path checks** (`packages/analyzer/src/filter.ts`): vendored or build folders, generated file names (`*_pb2.py`, `*.gen.ts`), declaration files (`*.d.ts`), minified files (`*.min.js`), unsupported languages, and files over the size cap are `skipped` with that reason. A repo's config may name `sourceFolders` (D37): files under those folders skip the build-folder check only, because there the folder holds hand-written source. A named folder that matches no file stops the run.
2. **Decode:** bytes that are not UTF-8 make the file `failed`, reason `not-utf8`.
3. **Content checks:** a generated marker (`@generated`, `DO NOT EDIT`, `auto-generated`) in the first 10 lines, or any line over 1000 characters, makes the file `skipped` (`generated` or `minified`).
4. **Parse:** a parse that runs past the time limit is `failed`, reason `timeout`. A tree with any ERROR or MISSING node is `failed`, reason `syntax-error` (D22). A failed file has no symbols and never fails the run.

Line counting: the text is split on `\n` (a trailing `\r` is dropped); a final newline does not start a new line. A line is non-blank if it has any non-whitespace character. Comment lines count.

## 2. Symbols

| Kind       | Python                                      | JS / TS                                                                        |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------ |
| `module`   | the file                                    | the file                                                                       |
| `class`    | `class`                                     | `class` declarations and class expressions                                     |
| `method`   | a function defined directly in a class body | a method or a function-valued field directly in a class body                   |
| `function` | every other `def`, and `lambda`             | function declarations and expressions, arrow functions, object-literal methods |

TS signatures without a body (overloads, abstract methods, interfaces) are not symbols.

**Range.** A symbol's line range includes its decorators. A module spans line 1 to its last line.

**Line ownership.** Each non-blank line belongs to exactly one symbol: of the symbols whose range holds the line, the one that starts latest. So a nested function owns its own lines and the outer function owns the rest.

## 3. Names (D18, D21)

A qualname is the parent's qualname, `/`, then this symbol's segment. A module's qualname is `<module>`, and top-level symbols do not repeat it (`app.py::main`, not `app.py::<module>/main`).

A symbol's segment is:

1. its own name, if it has one (`def f`, `class C`, `function f`, `m() {}`, `#p() {}`, `get x() {}`);
2. otherwise the name it is assigned to: a variable (`const f = () => ...`, `f = lambda: ...`), the last name of an assignment target (`exports.handler = ...`, `self.cb = ...` gives `handler`, `cb`), or a class field;
3. otherwise, inside object literals, dicts and keyword arguments, the key path: keys are joined with `.` while walking outward through enclosing objects and the calls they are passed to, stopping at a variable or assignment (whose name is prepended), at `export default` (which adds `default`), or at anything else. `const result = streamText({ tools: { getWeather: tool({ execute: async () => ... }) } })` gives `result.tools.getWeather.execute`;
4. otherwise `<anon:k>`, the k-th anonymous symbol of the same parent, counting from 1 in source order. A function passed directly as an argument (`arr.map(x => ...)`, `it("...", () => ...)`) is always anonymous. So is any key that is not a plain identifier.

The n-th symbol with the same segment under the same parent gets `#n` from the second one on (`x`, `x#2`).

Wrappers are looked through when walking outward: parentheses, `await`, `as`, `satisfies`, `!`.

## 4. Metrics

A symbol's own syntax is everything inside its definition except nested symbol definitions. Decorators belong to the enclosing symbol, because they run where the definition is.

- **branches:** Python `if`, `elif`, conditional expressions, `except`, `case`, comprehension `if`. JS / TS `if` (so `else if` counts once), ternaries, `case` (not `default`), `catch`.
- **loops:** Python `for`, `while`, comprehension `for`. JS / TS `for`, `for...in`, `for...of`, `while`, `do...while`.
- **maxNesting:** the deepest chain of branches and loops inside one another. `elif` and `else if` sit at the depth of their `if`.

## 5. Calls

Every call site belongs to the symbol whose own syntax holds it. Python `call`; JS / TS calls, `new`, and JSX elements whose tag starts with a capital letter (rendering a component is calling it). Lower-case JSX tags (`div`) are not calls.

The callee is resolved as follows.

**A plain name** `f(...)`:

1. `eval`, `exec`, `__import__` are `unresolvable`.
2. A symbol named `f` defined in the calling symbol or an enclosing one gives a `resolved` edge. A class body is not a scope for the methods inside it. If a name is defined more than once in a scope, the last definition wins.
3. A name imported from an in-repo module gives a `resolved` edge to that module's top-level symbol. If no such symbol exists (for example a constant), the call is `unresolvable`.
4. A name imported from outside the repo is `external`.
5. A parameter or a local variable that is not a symbol is `unresolvable`.
6. Anything else (built-ins and globals such as `print`, `len`, `fetch`, `console`) is `external`.

**A member** `obj.m(...)`:

1. `self.m` / `this.m` inside a class (directly, or in a nested function in Python, or an arrow in JS): the class's own method `m` gives a `resolved` edge.
2. `obj` is an in-repo module (`import pkg.mod as mod`, `import * as ns from "./x"`): its top-level `m` gives a `resolved` edge, otherwise `unresolvable`.
3. The leftmost name of `obj` is an import from outside the repo, or a built-in or global such as `console` or `Math`: `external`.
4. `obj` is an in-repo class: its method `m` gives a `resolved` edge.
5. Otherwise, by name: if the repo has methods named `m` in the same language (Python, or the JS / TS family), an `inferred` edge lists all of them as candidates. If it has none, the call is `external`.

**Anything else:** a subscript (`handlers[k]()`), the result of a call (`getattr(o, n)()`, `f()()`), or a dynamic `import(...)` is `unresolvable`. An immediately invoked function `(() => ...)()` is a `resolved` edge to that function. `super(...)` is `external`.

**Imports.** Python relative imports resolve from the importing file's folder. Absolute ones are tried from each folder above the importing file, nearest first, as `a/b.py` or `a/b/__init__.py`. A relative JS / TS specifier loses any `?query` or `#hash` first, since a browser loads `./rain.mjs?v=2` as `rain.mjs`; a build tool's `?raw`, `?url`, `?inline`, `?worker`, `?sharedworker` or `?init` loads the file as text, a URL or a worker, so that import counts as outside the repo. JS / TS relative specifiers are tried as written, then with `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, then as a folder `index`; a `.js` specifier also matches the `.ts` or `.tsx` file of the same name. A specifier that matches a `compilerOptions.paths` pattern (such as `@/*`) in the nearest `tsconfig.json` or `jsconfig.json` above the importing file is mapped through it and tried the same way; `extends` is not followed. Other specifiers are outside the repo. An in-repo import (relative or aliased) of a file that does not exist is `unresolvable`. A default import binds the module's `default` symbol, or the symbol named in `export default name`.

**Callbacks.** A name passed as a value is an edge with `via: "callback"` if it resolves to an in-repo symbol under the plain-name rules (or is `self.m` / `this.m` for an own method). Values are looked for in call arguments, keyword arguments, values of an object or dict passed directly as an argument (including shorthand `{ handler }`), and JSX attribute values. Anything else passed as a value is not counted.

**Decorators.** `@d` and `@d(...)` call `d` from the enclosing symbol: an in-repo `d` is an edge with `via: "decorator"`, otherwise it is counted like any other call. Calls inside the decorator's arguments are ordinary calls of the enclosing symbol.

Edges with the same caller, kind, target and `via` are merged, and `count` is the number of call sites.

## 6. Entry points

Each entry point records the rule that matched (`ENTRY_RULES` in the schema). One symbol may match several rules.

| Rule                      | Symbol   | Matches                                                                                                                                                   |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `py-main-guard`           | module   | a top-level `if __name__ == "__main__":` (either order)                                                                                                   |
| `py-main-function`        | function | a top-level `def main`                                                                                                                                    |
| `py-route-decorator`      | function | a decorator `@x.route(...)`, `@x.get(...)`, `.post`, `.put`, `.patch`, `.delete`, `.websocket`, `.api_route`                                              |
| `py-cli-decorator`        | function | a decorator `@x.command`, `@x.group`, with or without a call                                                                                              |
| `py-test-function`        | function | a top-level `def test*` in a test file                                                                                                                    |
| `py-test-method`          | method   | a `def test*` in a class that subclasses `TestCase` / `x.TestCase`, or in a class named `Test*` in a test file                                            |
| `js-package-bin`          | module   | a file named in a `package.json` `bin` (string or object), relative to that `package.json`                                                                |
| `js-package-main`         | module   | a file named in a `package.json` `main`                                                                                                                   |
| `js-file-route`           | module   | a module with a `createFileRoute(...)` call                                                                                                               |
| `js-handler-registration` | handler  | the function or in-repo name passed to `x.get / post / put / patch / delete / all / use("/path", ...)`, with a string first argument that starts with `/` |
| `js-exported-component`   | function | an exported function, or exported `const` arrow / function, in a `.jsx` or `.tsx` file, with a capitalized name and JSX in its own syntax                 |
| `js-worker-fetch`         | function | the `fetch` method of an `export default` object                                                                                                          |
| `js-durable-object`       | class    | an exported class whose name is a `class_name` in a `wrangler.json`, `wrangler.jsonc` or `wrangler.toml`                                                  |
| `js-test-block`           | function | the function passed to `it(...)` or `test(...)` (or `.only`, `.skip`) in a test file                                                                      |

Test files are recognized by `isTestPath` in the filter.

## 7. Duplicate fingerprints

Functions and methods with at least 4 own non-blank lines get a fingerprint: a 64-bit FNV-1a hash (16 hex digits) of the definition's syntax shape. The shape is the tree of named node types in order, with comments left out and each nested symbol replaced by one placeholder. Names, literal values, comments and formatting do not change it, so two copies of a function with renamed variables match. Everything else gets `null`.

## 8. Attribution and template code

The pipeline runs `git blame -w -M -C` at the analyzed commit and tells the analyzer which lines of each file are the owner's (D10). A symbol's `ownerLines` counts its owned non-blank lines that blame credits to the owner. Symbols in a file listed in `template.paths`, and symbols listed in `template.symbols` together with their anonymous descendants (down to the next named symbol), have `template: true` (D19). A template entry that matches nothing stops the run.

## 9. Known limits, stated plainly

- Names are resolved by scope and imports only, not by types. `obj.save()` with no type information lists every in-repo `save` method as a candidate.
- CommonJS `require` bindings are treated as outside the repo, and tsconfig `extends` is not followed when reading path aliases.
- Inherited methods called through `self` / `this` are found only by name (an `inferred` edge).
- A function stored in a variable and called later is `unresolvable` unless the variable itself is a symbol.
