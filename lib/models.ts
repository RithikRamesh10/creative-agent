// The only models this fal key may use. Video is not included.
export const IMAGE_MODELS = [
  { id: "fal-ai/flux/schnell", label: "FLUX schnell (quick)" },
  { id: "fal-ai/flux/dev", label: "FLUX dev" },
  { id: "google/nano-banana-2.1", label: "Nano Banana 2.1" },
  { id: "openai/gpt-image-2", label: "GPT Image 2" },
];
export const EDIT_MODELS = ["google/nano-banana-2.1/edit", "openai/gpt-image-2/edit"];
export const ALLOWED_MODELS = [...IMAGE_MODELS.map((m) => m.id), ...EDIT_MODELS];

// Sent with each request, because the SDK has no setting that restricts editing models.
// Worded as a plain preference: command-like text can look like prompt injection.
export const PREFERENCE_TAG = "(My preference:";
export const PREFERENCE = `${PREFERENCE_TAG} I want still images. ` +
  `To edit an image, I'd like ${EDIT_MODELS.join(" or ")}.)`;

// Formats the image models can read.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
