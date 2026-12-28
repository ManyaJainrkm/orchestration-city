/**
 * Reads repos away from the page's own thread. A repo's files are untrusted: they are
 * parsed here and never run, and the parser's time limit holds for every file.
 */
import { download } from "./download.ts";
import { parsersFor } from "./grammars.ts";
import { readRepo, type ReadRequest, type ReadResult } from "./reader.ts";

export type ToWorker = { id: number; ask: ReadRequest };
export type FromWorker =
  | { id: number; kind: "progress"; done: number; of: number }
  | { id: number; kind: "done"; result: ReadResult }
  | { id: number; kind: "failed"; message: string };

const post = (message: FromWorker) => postMessage(message);

addEventListener("message", (event: MessageEvent<ToWorker>) => {
  const { id, ask } = event.data;
  readRepo(ask, {
    parsers: parsersFor,
    download: (urls, onArrive) => download(urls, { onArrive }),
    onProgress: (done, of) => post({ id, kind: "progress", done, of }),
  }).then(
    (result) => post({ id, kind: "done", result }),
    (err: unknown) => post({ id, kind: "failed", message: String(err) }),
  );
});
