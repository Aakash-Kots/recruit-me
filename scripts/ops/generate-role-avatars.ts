// Draws the fixed set of role category avatars into `public/avatars/roles/`, one
// webp per category. Run once and commit the files; re-roll a bad one with
// `--only=<category> --force`. The image model is free.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { MODEL_ROLE_AVATAR } from "@/lib/constants/models";
import { ROLE_AVATAR_DIRECTORY } from "@/lib/constants/roles";
import { RoleCategory } from "@/lib/enums/roles";
import { openRouterImageGenerationSchema } from "@/lib/schemas";
import { openrouter } from "@/server/ai/openrouter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Image-only models are served on OpenRouter's `/images` route, which the OpenAI
// SDK has no method for, so the request goes through its raw `post`.
type ImageGenerationBody = {
  model: string;
  prompt: string;
  output_format: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every category shares this prefix word for word, so the set reads as one style even
// though each image is drawn by a separate call.
const AVATAR_STYLE =
  "Flat vector avatar illustration. Head and shoulders, centred, facing slightly " +
  "toward the viewer, friendly relaxed expression. A single soft pastel circle " +
  "behind the figure on a plain white background. Clean geometric shapes, limited " +
  "palette, consistent medium line weight, no gradients, no text, no logos, no " +
  "border. Square composition.";

const AVATAR_SUBJECTS: Record<RoleCategory, string> = {
  [RoleCategory.Engineering]:
    "A young Indian man in his late twenties, a software engineer, short black " +
    "hair, light stubble, charcoal hoodie, headphones resting around his neck.",
  [RoleCategory.Design]:
    "A Black woman in her thirties, a product designer, curly natural hair, " +
    "round glasses, mustard sweater.",
  [RoleCategory.Product]:
    "An East Asian woman in her thirties, a product manager, shoulder-length " +
    "straight hair, navy blazer over a white t-shirt.",
  [RoleCategory.Data]:
    "A Latino man in his thirties, a data scientist, neat short beard, " +
    "rectangular glasses, olive button-down shirt.",
  [RoleCategory.Sales]:
    "A white man in his thirties, a sales lead, short wavy brown hair, confident " +
    "smile, light blue shirt with rolled sleeves.",
  [RoleCategory.Marketing]:
    "A Middle Eastern woman in her twenties, a marketer, patterned headscarf, " +
    "denim jacket.",
  [RoleCategory.Operations]:
    "A Southeast Asian man in his forties, an operations lead, short hair, " +
    "wearing a light headset, green polo shirt.",
  [RoleCategory.CustomerSupport]:
    "A Black man in his twenties, a customer support agent, short twists, " +
    "wearing a slim headset with a microphone, teal crew-neck sweater.",
  [RoleCategory.People]:
    "A white woman in her fifties, a recruiter, silver bob haircut, warm smile, " +
    "soft cardigan.",
  [RoleCategory.General]:
    "A simple friendly figure drawn as a faceless soft grey silhouette with no " +
    "distinguishing features.",
};

/** Rendered at twice the largest size the app shows, for sharp high-DPI screens. */
const AVATAR_PIXELS = 256;

const AVATAR_WEBP_QUALITY = 85;

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { only: { type: "string" }, force: { type: "boolean" } },
  strict: true,
});

const onlyCategory = Object.values(RoleCategory).find(
  (category) => category === values.only,
);
if (values.only !== undefined && onlyCategory === undefined) {
  console.error(
    `Unknown category "${values.only}". One of: ${Object.values(RoleCategory).join(", ")}`,
  );
  process.exit(1);
}

const outputDirectory = join("public", ROLE_AVATAR_DIRECTORY);
await mkdir(outputDirectory, { recursive: true });

const categories = onlyCategory === undefined ? Object.values(RoleCategory) : [onlyCategory];
const failedCategories: RoleCategory[] = [];

for (const category of categories) {
  const outputPath = join(outputDirectory, `${category}.webp`);
  if (existsSync(outputPath) && values.force !== true) {
    console.log(`${category}: exists, skipped (pass --force to redraw)`);
    continue;
  }

  const body: ImageGenerationBody = {
    model: MODEL_ROLE_AVATAR,
    prompt: `${AVATAR_STYLE}\n\nSubject: ${AVATAR_SUBJECTS[category]}`,
    output_format: "png",
  };

  try {
    const generation = openRouterImageGenerationSchema.parse(
      await openrouter.post("/images", { body }),
    );
    const base64 = generation.data[0]?.b64_json ?? "";

    await sharp(Buffer.from(base64, "base64"))
      .resize(AVATAR_PIXELS, AVATAR_PIXELS, { fit: "cover" })
      .webp({ quality: AVATAR_WEBP_QUALITY })
      .toFile(outputPath);
    console.log(`${category}: wrote ${outputPath}`);
  } catch (error) {
    failedCategories.push(category);
    console.error(
      `${category}: failed, ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

if (failedCategories.length > 0) {
  console.error(
    `\nFailed: ${failedCategories.join(", ")}. Re-run with --only=<category>.`,
  );
  process.exit(1);
}

export {};
