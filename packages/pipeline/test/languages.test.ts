/**
 * The languages read by the shared table (docs/analyzer-rules.md section 10, D49). Each has a
 * small program and what a person reading it would expect: its functions with their branches,
 * loops and depth, who calls whom and how certain that is, and where it starts.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeRepo, type Parsers } from "@orchestration-city/analyzer";
import { CodebaseIR, splitSymbolId } from "@orchestration-city/schema";
import { loadPinnedParsers } from "../src/grammars.ts";

let parsers: Parsers;
beforeAll(async () => {
  parsers = await loadPinnedParsers();
});

/** "name kind branches/loops/depth" per function, "a -> b" or "a ~> b, c", and entry points. */
function read(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const ir = analyzeRepo({
    repo: { owner: "o", name: "r", commit: "0".repeat(40) },
    files: Object.entries(files).map(([path, text]) => {
      const bytes = encoder.encode(text);
      return { path, size: bytes.length, bytes };
    }),
    parsers,
    isOwnerLine: () => true,
  });
  expect(CodebaseIR.safeParse(ir).error?.issues ?? []).toEqual([]);
  const short = (id: string) => splitSymbolId(id).qualname;
  return {
    failed: ir.files.flatMap((f) => (f.status === "failed" ? [f.path] : [])),
    functions: ir.symbols
      .filter((s) => s.kind === "function" || s.kind === "method")
      .map(({ id, kind, metrics: m }) =>
        [short(id), kind, `${String(m.branches)}/${String(m.loops)}/${String(m.maxNesting)}`].join(
          " ",
        ),
      ),
    calls: ir.calls.map((c) =>
      c.kind === "resolved"
        ? `${short(c.from)} -> ${short(c.to)}`
        : `${short(c.from)} ~> ${c.candidates.map(short).join(", ")}`,
    ),
    entries: ir.entryPoints.map((e) => `${short(e.symbol)} ${e.rule}`),
    external: Object.fromEntries(
      ir.symbols.flatMap((s) =>
        s.calls.external > 0 ? [[short(s.id), s.calls.external] as const] : [],
      ),
    ),
  };
}

describe("languages read by the shared table", () => {
  it("Java", () => {
    const r = read({
      "src/App.java": `
public class App {
  private final Store store = new Store();
  public static void main(String[] args) {
    for (String a : args) {
      if (a.isEmpty()) { continue; } else if (a.length() > 3) { run(a); }
    }
  }
  static void run(String a) { Store.open(); }
  @GetMapping("/x")
  public String page() { return this.title(); }
  String title() { return store.load(); }
}`,
      "src/Store.java": `
class Store {
  static void open() {}
  String load() {
    switch (1) { case 1: return "a"; default: return "b"; }
  }
}`,
      "test/StoreTest.java": `
class StoreTest {
  @Test void loads() { new Store().load(); }
}`,
    });
    expect(r.functions).toEqual([
      "App/main method 2/1/2",
      "App/page method 0/0/0",
      "App/run method 0/0/0",
      "App/title method 0/0/0",
      "Store/load method 1/0/1",
      "Store/open method 0/0/0",
      "StoreTest/loads method 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "App -> Store",
      "App/main -> App/run",
      "App/page -> App/title",
      "App/run -> Store/open",
      "App/title ~> Store/load",
      "StoreTest/loads ~> Store/load",
      "StoreTest/loads -> Store",
    ]);
    expect(r.entries).toEqual([
      "App/main main-function",
      "App/page route-annotation",
      "StoreTest/loads test-annotation",
    ]);
    expect(r.external).toEqual({ "App/main": 2 });
  });

  it("Kotlin", () => {
    const r = read({
      "app/Main.kt": `
class MainActivity : AppCompatActivity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    show(3)
  }
  private fun show(n: Int) {
    for (i in 0..n) {
      when (i) {
        1 -> draw()
        else -> print(i)
      }
    }
  }
}

@Composable
fun draw() { listOf(1).map { twice(it) } }

fun twice(x: Int) = if (x > 0) x * 2 else 0

fun main() { Shelf().fill() }`,
      "app/Shelf.kt": `
class Shelf {
  fun fill() {}
}`,
    });
    expect(r.functions).toEqual([
      "MainActivity/onCreate method 0/0/0",
      "MainActivity/show method 1/1/2",
      "draw function 0/0/0",
      "draw/<anon:1> function 0/0/0",
      "main function 0/0/0",
      "twice function 1/0/1",
      "Shelf/fill method 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "MainActivity/onCreate -> MainActivity/show",
      "MainActivity/show -> draw",
      "draw/<anon:1> -> twice",
      "main ~> Shelf/fill",
      "main -> Shelf",
    ]);
    expect(r.entries).toEqual([
      "MainActivity/onCreate app-screen",
      "draw app-screen",
      "main main-function",
    ]);
  });

  it("C#", () => {
    const r = read({
      "Assets/Player.cs": `
public class Player : MonoBehaviour {
  void Update() { Move(1); this.Jump(); }
  void Move(int d) { foreach (var x in xs) { if (x > d) { Debug.Log(x); } } }
  int Jump() => Physics.Lift(2);
}
static class Physics { public static int Lift(int n) { return n > 1 ? n : 0; } }`,
      "Api/UsersController.cs": `
class UsersController {
  [HttpGet("users")]
  public string List() { return new Player().ToString(); }
}`,
      "Program.cs": `class Program { static void Main(string[] args) { } }`,
    });
    expect(r.functions).toEqual([
      "UsersController/List method 0/0/0",
      "Physics/Lift method 1/0/1",
      "Player/Jump method 0/0/0",
      "Player/Move method 1/1/2",
      "Player/Update method 0/0/0",
      "Program/Main method 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "UsersController/List -> Player",
      "Player/Jump -> Physics/Lift",
      "Player/Update -> Player/Jump",
      "Player/Update -> Player/Move",
    ]);
    expect(r.entries).toEqual([
      "UsersController/List route-annotation",
      "Player/Update game-message",
      "Program/Main main-function",
    ]);
  });

  it("Go", () => {
    const r = read({
      "main.go": `
package main

func main() {
	s := store.Open("x")
	http.HandleFunc("/items", func(w http.ResponseWriter, r *http.Request) { list(w) })
	s.Save()
}

func list(w io.Writer) {
	for i := range 3 {
		if i > 1 {
			fmt.Fprintln(w, i)
		} else if i == 0 {
			continue
		}
	}
}`,
      "store/store.go": `
package store

type Store struct{}

func Open(p string) *Store { return build(p) }

func build(p string) *Store { return &Store{} }

func (s *Store) Save() error { return s.flush() }

func (s *Store) flush() error { return nil }`,
      "store/store_test.go": `
package store

func TestSave(t *testing.T) { Open("a").Save() }`,
    });
    expect(r.functions).toEqual([
      "list function 2/1/2",
      "main function 0/0/0",
      "main/<anon:1> function 0/0/0",
      "Open function 0/0/0",
      "Store.Save method 0/0/0",
      "Store.flush method 0/0/0",
      "build function 0/0/0",
      "TestSave function 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "main ~> Store.Save",
      "main -> Open",
      "main/<anon:1> -> list",
      "Open -> build",
      "Store.Save -> Store.flush",
      "TestSave ~> Store.Save",
      "TestSave -> Open",
    ]);
    expect(r.entries).toEqual([
      "main main-function",
      "main/<anon:1> route-handler",
      "TestSave test-function",
    ]);
  });

  it("Rust", () => {
    const r = read({
      "src/main.rs": `
mod store;
struct App;
impl App {
    fn new() -> Self { App }
    fn run(&self) { self.step(); store::open(); }
    fn step(&self) { while true { match 1 { 1 => {} , _ => {} } } }
}
fn main() { let a = App::new(); a.run(); println!("x"); }

#[tokio::test]
async fn works() { main(); }`,
      "src/store.rs": `pub fn open() { if a { b() } else if c { d() } }`,
    });
    expect(r.functions).toEqual([
      "App/new method 0/0/0",
      "App/run method 0/0/0",
      "App/step method 1/1/2",
      "main function 0/0/0",
      "works function 0/0/0",
      "open function 2/0/1",
    ]);
    expect(r.calls).toEqual([
      "App/run -> App/step",
      "App/run -> open",
      "main ~> App/run",
      "main -> App/new",
      "works -> main",
    ]);
    expect(r.entries).toEqual(["main main-function", "works test-annotation"]);
  });

  it("C and C++, with macros the grammar cannot place", () => {
    const r = read({
      "src/main.c": `
#include "list.h"
MODULE_LICENSE("GPL")
static int count(int n) { return n ? count(n - 1) : 0; }
int main(void) { count(3); list_add(1); printf("x"); return 0; }`,
      "src/list.c": `void list_add(int v) { for (;;) { switch (v) { case 1: break; default: break; } } }`,
      "src/shape.cpp": `
class Shape {
 public:
  Shape() { reset(); }
  double area() const { return 0; }
  void reset();
};
void Shape::reset() { this->area(); }
`,
    });
    expect(r.failed).toEqual([]);
    expect(r.functions).toEqual([
      "list_add function 1/1/2",
      "count function 1/0/1",
      "main function 0/0/0",
      "Shape.reset method 0/0/0",
      "Shape/Shape method 0/0/0",
      "Shape/area method 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "count -> count",
      "main ~> list_add",
      "main -> count",
      "Shape.reset -> Shape/area",
      "Shape/Shape -> Shape.reset",
    ]);
    expect(r.entries).toEqual(["main main-function"]);
  });

  it("Ruby", () => {
    const r = read({
      "app/controllers/posts_controller.rb": `
class PostsController < ApplicationController
  def index
    @posts = Post.recent(3)
    render_all if ready?
  end

  def render_all
    @posts.each do |p|
      p.save!
    end
  end
end`,
      "app/models/post.rb": `
class Post
  def self.recent(n)
    n > 1 ? all : none
  end

  def save!
  end
end`,
      "spec/post_spec.rb": `
describe Post do
  it "saves" do
    Post.new.save!
  end
end`,
    });
    expect(r.functions).toEqual([
      "PostsController/index method 1/0/1",
      "PostsController/render_all method 0/1/1",
      "PostsController/render_all/<anon:1> function 0/0/0",
      "Post/recent method 1/0/1",
      "Post/save method 0/0/0",
      "<anon:1> function 0/0/0",
      "<anon:1>/<anon:1> function 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "PostsController/index -> Post/recent",
      "PostsController/render_all/<anon:1> ~> Post/save",
      "<anon:1>/<anon:1> ~> Post/save",
    ]);
    expect(r.entries).toEqual([
      "PostsController/index controller-action",
      "PostsController/render_all controller-action",
      "<anon:1>/<anon:1> test-function",
    ]);
  });

  it("PHP", () => {
    const r = read({
      "index.php": `<html><?php
require "lib.php";
$twice = fn($x) => double($x);
foreach (Cart::all() as $c) { if ($c) { echo double($c); } elseif ($d) {} }
?></html>`,
      "lib.php": `<?php
function double($x) { return $x * 2; }
class Cart {
  static function all() { return self::load(); }
  static function load() { return [new Cart()]; }
  function total() { return $this->sum(); }
  private function sum() { try { return 1; } catch (E $e) { return 0; } }
}`,
    });
    expect(r.functions).toEqual([
      "twice function 0/0/0",
      "Cart/all method 0/0/0",
      "Cart/load method 0/0/0",
      "Cart/sum method 1/0/1",
      "Cart/total method 0/0/0",
      "double function 0/0/0",
    ]);
    expect(r.calls).toEqual([
      "<module> ~> double",
      "<module> -> Cart/all",
      "twice ~> double",
      "Cart/all -> Cart/load",
      "Cart/load -> Cart",
      "Cart/total -> Cart/sum",
    ]);
    expect(r.entries).toEqual(["<module> index-script"]);
  });
});
