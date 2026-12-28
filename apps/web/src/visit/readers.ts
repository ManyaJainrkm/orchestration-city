/** The workers that read repos: up to two, so one large repo does not hold up the others. */
import type { ReadRequest, ReadResult } from "./reader.ts";
import type { FromWorker, ToWorker } from "./worker.ts";

interface Job {
  resolve: (result: ReadResult) => void;
  reject: (err: Error) => void;
  onProgress: (done: number, of: number) => void;
}

export class Readers {
  readonly #lanes: { worker: Worker; jobs: Map<number, Job> }[] = [];
  readonly #most = navigator.hardwareConcurrency >= 4 ? 2 : 1;
  #next = 0;

  read(ask: ReadRequest, onProgress: Job["onProgress"]): Promise<ReadResult> {
    const lane = this.#lane();
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      lane.jobs.set(id, { resolve, reject, onProgress });
      lane.worker.postMessage({ id, ask } satisfies ToWorker);
    });
  }

  /** The least busy worker, or a new one while there is room. */
  #lane() {
    const idle = this.#lanes.find((l) => l.jobs.size === 0);
    if (idle) return idle;
    if (this.#lanes.length < this.#most) return this.#start();
    return this.#lanes.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a));
  }

  #start() {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const lane = { worker, jobs: new Map<number, Job>() };
    worker.addEventListener("message", (event: MessageEvent<FromWorker>) => {
      const m = event.data;
      const job = lane.jobs.get(m.id);
      if (!job) return;
      if (m.kind === "progress") {
        job.onProgress(m.done, m.of);
        return;
      }
      lane.jobs.delete(m.id);
      if (m.kind === "done") job.resolve(m.result);
      else job.reject(new Error(m.message));
    });
    // A worker that fails outright takes its jobs with it; the next repo gets a new one.
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      this.#drop(lane, event.message || "the reader stopped");
    });
    this.#lanes.push(lane);
    return lane;
  }

  #drop(lane: { worker: Worker; jobs: Map<number, Job> }, why: string) {
    lane.worker.terminate();
    const i = this.#lanes.indexOf(lane);
    if (i >= 0) this.#lanes.splice(i, 1);
    for (const job of lane.jobs.values()) job.reject(new Error(why));
    lane.jobs.clear();
  }

  close() {
    for (const lane of [...this.#lanes]) this.#drop(lane, "closed");
  }
}
