// Checks your fal key step by step. Run: npm run check
// Add "-- --image" to also generate one test image (uses a little credit).
const { createFalClient } = require("@fal-ai/client");

const fal = createFalClient({ credentials: () => process.env.FAL_KEY });
const show = (e) => `${e.status ?? ""} ${e.message} ${e.body ? JSON.stringify(e.body) : ""}`;

async function step(name, run) {
  try {
    console.log("OK    ", name, (await run()) ?? "");
    return true;
  } catch (error) {
    console.log("FAILED", name, "->", show(error));
    process.exitCode = 1;
    return false;
  }
}

async function main() {
  if (!process.env.FAL_KEY) return console.log("FAL_KEY is missing from .env.local");
  const access = await step("Agent access", async () => {
    await fal.agent.models.listAgentModels();
  });
  await step("File upload", async () => {
    await fal.storage.upload(new Blob(["test"], { type: "text/plain" }), { lifecycle: { expiresIn: "1d" } });
  });
  if (!access || !process.argv.includes("--image")) return;

  await step("Generate one image", async () => {
    let r = await fal.agent.responses.create({
      input: "A red apple on a white table. Use the model fal-ai/flux/schnell. One image only.",
      fal: {
        generation_settings_overrides: {
          reviewBeforeGenerating: false,
          preferredModels: { "text-to-image": "fal-ai/flux/schnell" },
        },
      },
    });
    for (let i = 0; i < 60; i++) {
      if (r.artifacts.length) return r.artifacts[0].files?.[0]?.url;
      if (["failed", "cancelled", "incomplete", "completed"].includes(r.status) || r.fal.phase === "waiting_for_input") break;
      await new Promise((done) => setTimeout(done, 3000));
      r = await fal.agent.responses.retrieve(r.id);
    }
    throw new Error(`No image. Status ${r.status}. ${r.error?.message ?? r.output_text}`);
  });
}
main();
