// src/config/quoteOptions.js
// Choices on the quote form. Keep the keys in step with backend/lib/quoteDetails.js.

export const PURPOSES = [
  { value: "replacement", label: "Replacement part", icon: "🔧" },
  { value: "gift", label: "Gift or decor", icon: "🎁" },
  { value: "prototype", label: "Prototype", icon: "📐" },
  { value: "figure", label: "Figure / miniature", icon: "🗿" },
  { value: "cosplay", label: "Cosplay or prop", icon: "🎭" },
  { value: "other", label: "Something else", icon: "✨" },
];

export const STARTING_POINTS = [
  { value: "file", label: "I have a 3D file", hint: "STL, 3MF, STEP or OBJ — upload it below." },
  { value: "photos", label: "Photos or measurements", hint: "Upload photos of the part (with a ruler if you can) or a sketch." },
  { value: "idea", label: "Just an idea", hint: "Describe it and we'll let you know if it needs design work first." },
];

// Plain-language "how will it be used?" — we pick the right material from this.
export const USES = [
  { value: "display", label: "Display / decoration", hint: "Smooth finish, lots of colors (PLA)." },
  { value: "everyday", label: "Everyday use", hint: "Handled often, needs to last (PLA+ or PETG)." },
  { value: "strong", label: "Needs to be strong", hint: "Brackets, clips, tools — thicker walls and more infill." },
  { value: "outdoor", label: "Outdoors or heat", hint: "In a car or the sun — won't warp (ASA or PETG)." },
  { value: "flexible", label: "Flexible / rubbery", hint: "Bends without breaking (TPU)." },
];

// Only shown under "I know my print settings"
export const MATERIALS = ["PLA", "PLA+", "PETG", "ABS/ASA", "TPU", "Resin"];
export const STRENGTHS = ["15% infill", "30% infill", "50%+ infill"];
export const QUALITIES = ["0.28mm (draft)", "0.20mm (standard)", "0.12mm (fine)"];

// Upload limits — match backend/routes/quotes.js; total stays under Cloudflare's 100 MB request limit.
export const MAX_FILES = 5;
export const MAX_FILE_MB = 25;
export const MAX_TOTAL_MB = 90;
export const ALLOWED_EXT = [".stl", ".3mf", ".step", ".stp", ".obj", ".zip", ".png", ".jpg", ".jpeg", ".webp"];
