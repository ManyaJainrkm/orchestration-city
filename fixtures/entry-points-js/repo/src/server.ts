import express from "express";

const app = express();

function health(_req: unknown, res: { send(body: string): void }): void {
  res.send("ok");
}

app.get("/health", health);
app.post("/items", (_req, res) => res.json([]));

export default {
  async fetch(request: Request): Promise<Response> {
    return new Response(request.url);
  },
};

export class RoomState {
  count = 0;
}
