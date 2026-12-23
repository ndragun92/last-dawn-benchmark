// Talks to a running ComfyUI: gives it a graph, waits, and fetches what came out.
export const AT = process.env.COMFY ?? "http://127.0.0.1:8188";

export async function run(graph, minutes = 15) {
  const answer = await fetch(`${AT}/prompt`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt: graph }),
  });
  const said = await answer.json();
  if (!answer.ok) throw new Error(`ComfyUI: ${JSON.stringify(said).slice(0, 1500)}`);
  const until = Date.now() + minutes * 60000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 700));
    const job = (await (await fetch(`${AT}/history/${said.prompt_id}`)).json())[said.prompt_id];
    if (!job) continue;
    if (job.status?.status_str === "error")
      throw new Error(
        JSON.stringify(job.status.messages.find(([k]) => k === "execution_error") ?? "").slice(0, 1500),
      );
    return Object.values(job.outputs).flatMap((o) =>
      Object.values(o)
        .flat()
        .filter((f) => f?.filename),
    );
  }
  throw new Error("ComfyUI took too long.");
}

export async function fetchFile({ filename, subfolder = "", type = "output" }) {
  const answer = await fetch(`${AT}/view?${new URLSearchParams({ filename, subfolder, type })}`);
  if (!answer.ok) throw new Error(`${filename}: HTTP ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

export async function give(name, bytes) {
  const form = new FormData();
  form.append("image", new Blob([bytes]), name);
  form.append("overwrite", "true");
  const answer = await fetch(`${AT}/upload/image`, { method: "POST", body: form });
  if (!answer.ok) throw new Error(`Upload of ${name}: HTTP ${answer.status}`);
  return (await answer.json()).name;
}

/** Gives the graphics card back. */
export const free = () =>
  fetch(`${AT}/free`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ unload_models: true, free_memory: true }),
  });
