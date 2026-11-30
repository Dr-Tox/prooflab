// Run only in CI/build. Public ONNX weights are downloaded into a static
// artifact, never requested from a third party at browser inference time.
// All runtime requests remain same-origin GETs, with no manuscript data.
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, readdir, rename, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { join, dirname } from "node:path";

const MODEL_REPO = "Meyssa/gector-base-2020";
// This revision is stable; future upgrades require separate model review.
const MODEL_REV = "ff9abe8";
const files = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "merges.txt",
  "vocab.json",
  "id2label.json",
  "onnx/model_quantized.onnx",
];
const cacheRoot = ".prooflab-ml-cache/prooflab-gec";
const deployed = "dist/ml-models/prooflab-gec";

for (const name of files) {
  const source = join(cacheRoot, name);
  await mkdir(dirname(source), { recursive: true });
  let valid = false;
  try {
    valid =
      (await stat(source)).size > (name.endsWith(".onnx") ? 100_000_000 : 10);
  } catch {
    /* not cached */
  }
  if (!valid) {
    const url =
      "https://huggingface.co/" +
      MODEL_REPO +
      "/resolve/" +
      MODEL_REV +
      "/" +
      name +
      "?download=true";
    const reply = await fetch(url);
    if (
      !reply.ok ||
      !reply.body ||
      (reply.headers.get("content-type") ?? "").includes("text/html")
    )
      throw Error(
        "ML model asset unavailable: " + name + " (" + reply.status + ")",
      );
    const temp = source + ".tmp";
    await pipeline(Readable.fromWeb(reply.body), createWriteStream(temp));
    await rename(temp, source);
    if ((await stat(source)).size < (name.endsWith(".onnx") ? 100_000_000 : 10))
      throw Error("Unexpected small model asset: " + name);
  }
  const target = join(deployed, name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
  const bytes = (await stat(source)).size;
  console.log("ML static asset staged:", name, bytes);
}
// The inference runtime is a pinned npm dependency, not a runtime CDN.
const runtime = "dist/ml-runtime";
await mkdir(runtime, { recursive: true });
const search = [
  "node_modules/@huggingface/transformers/dist",
  "node_modules/onnxruntime-web/dist",
];
const found = new Set();
for (const dir of search) {
  let names = [];
  try {
    names = await readdir(dir);
  } catch {
    continue;
  }
  for (const name of names) {
    if (!/^ort-wasm.*\.(?:wasm|mjs)$/u.test(name) || found.has(name)) continue;
    await copyFile(join(dir, name), join(runtime, name));
    found.add(name);
  }
}
if (!found.has("ort-wasm-simd-threaded.jsep.wasm"))
  throw Error("ONNX WebAssembly runtime was not staged");
console.log("ML runtime assets staged:", [...found].sort());
