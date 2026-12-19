import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { generateImageToDisk, sanitizeFilename } from "../src/generate.js";
import type { ImageRegistry } from "../src/providers/registry.js";

function registry(images: Buffer[], onCall?: () => void): ImageRegistry {
  return {
    models: ["fake"],
    defaultModel: "fake",
    resolve: () => ({
      modelId: "fake-v1",
      generate: async () => {
        onCall?.();
        return { images, mimeType: "image/png" };
      },
    }),
  };
}

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "imagenate-fn-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("sanitizeFilename", () => {
  it("strips directories, extensions and unsafe characters", () => {
    assert.equal(sanitizeFilename("../../etc/passwd"), "passwd");
    assert.equal(sanitizeFilename("hero banner.png"), "hero-banner");
    assert.equal(sanitizeFilename("café/logo v2.jpeg"), "logo-v2");
    assert.equal(sanitizeFilename(".hidden"), "hidden");
  });

  it("rejects names with nothing usable", () => {
    assert.throws(() => sanitizeFilename("..."), /no usable characters/);
    assert.throws(() => sanitizeFilename("/"), /no usable characters/);
  });
});

describe("generateImageToDisk filename", () => {
  it("saves under the requested name", async () => {
    const out = await generateImageToDisk({
      registry: registry([Buffer.from("a")]),
      prompt: "x",
      model: "fake",
      outputDir: dir,
      filename: "hero-banner",
    });
    assert.deepEqual(out.savedFiles, [path.join(dir, "hero-banner.png")]);
  });

  it("never overwrites: a clash gets -v2", async () => {
    fs.writeFileSync(path.join(dir, "hero.png"), "old");
    const out = await generateImageToDisk({
      registry: registry([Buffer.from("new")]),
      prompt: "x",
      model: "fake",
      outputDir: dir,
      filename: "hero",
    });
    assert.deepEqual(out.savedFiles, [path.join(dir, "hero-v2.png")]);
    assert.equal(fs.readFileSync(path.join(dir, "hero.png"), "utf8"), "old");
  });

  it("numbers several images from one request", async () => {
    const out = await generateImageToDisk({
      registry: registry([Buffer.from("1"), Buffer.from("2")]),
      prompt: "x",
      model: "fake",
      outputDir: dir,
      filename: "set",
    });
    assert.deepEqual(out.savedFiles, [path.join(dir, "set.png"), path.join(dir, "set-2.png")]);
  });

  it("rejects a bad filename before calling the provider", async () => {
    let called = false;
    await assert.rejects(
      generateImageToDisk({
        registry: registry([Buffer.from("a")], () => (called = true)),
        prompt: "x",
        model: "fake",
        outputDir: dir,
        filename: "///",
      }),
      /no usable characters/,
    );
    assert.equal(called, false);
  });
});
