// Draws the fixed set of pipeline role avatars into `public/avatars/roles/`, one
// webp per role. Run once and commit the files; re-roll a bad one with
// `--only=<role> --force`. Costs a few cents on the image model.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type OpenAI from "openai";
import sharp from "sharp";
import { MODEL_PIPELINE_ROLE_AVATAR } from "@/lib/constants/models";
import { PIPELINE_ROLE_AVATAR_DIRECTORY } from "@/lib/constants/pipelines";
import { MessageRole } from "@/lib/enums/ai";
import { PipelineRole } from "@/lib/enums/pipelines";
import { openRouterImageCompletionSchema } from "@/lib/schemas";
import { openrouter } from "@/server/ai/openrouter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The SDK types `modalities` as text or audio and has no `image_config`; both are
// OpenRouter extensions for image output, so the request goes through the raw
// `post` and its response is validated by schema instead of the SDK's types.
type ImageCompletionBody = Omit<
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  "modalities"
> & {
  modalities: string[];
  image_config: { aspect_ratio: string };
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every role shares this prefix word for word, so the set reads as one style even
// though each image is drawn by a separate call.
const AVATAR_STYLE =
  "Flat vector avatar illustration. Head and shoulders, centred, facing slightly " +
  "toward the viewer, friendly relaxed expression. A single soft pastel circle " +
  "behind the figure on a plain white background. Clean geometric shapes, limited " +
  "palette, consistent medium line weight, no gradients, no text, no logos, no " +
  "border. Square composition.";

const AVATAR_SUBJECTS: Record<PipelineRole, string> = {
  [PipelineRole.Engineering]:
    "A young Indian man in his late twenties, a software engineer, short black " +
    "hair, light stubble, charcoal hoodie, headphones resting around his neck.",
  [PipelineRole.Design]:
    "A Black woman in her thirties, a product designer, curly natural hair, " +
    "round glasses, mustard sweater.",
  [PipelineRole.Product]:
    "An East Asian woman in her thirties, a product manager, shoulder-length " +
    "straight hair, navy blazer over a white t-shirt.",
  [PipelineRole.Data]:
    "A Latino man in his thirties, a data scientist, neat short beard, " +
    "rectangular glasses, olive button-down shirt.",
  [PipelineRole.Sales]:
    "A white man in his thirties, a sales lead, short wavy brown hair, confident " +
    "smile, light blue shirt with rolled sleeves.",
  [PipelineRole.Marketing]:
    "A Middle Eastern woman in her twenties, a marketer, patterned headscarf, " +
    "denim jacket.",
  [PipelineRole.Operations]:
    "A Southeast Asian man in his forties, an operations lead, short hair, " +
    "wearing a light headset, green polo shirt.",
  [PipelineRole.People]:
    "A white woman in her fifties, a recruiter, silver bob haircut, warm smile, " +
    "soft cardigan.",
  [PipelineRole.General]:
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

const onlyRole = Object.values(PipelineRole).find(
  (role) => role === values.only,
);
if (values.only !== undefined && onlyRole === undefined) {
  console.error(
    `Unknown role "${values.only}". One of: ${Object.values(PipelineRole).join(", ")}`,
  );
  process.exit(1);
}

const outputDirectory = join("public", PIPELINE_ROLE_AVATAR_DIRECTORY);
await mkdir(outputDirectory, { recursive: true });

const roles = onlyRole === undefined ? Object.values(PipelineRole) : [onlyRole];
const failedRoles: PipelineRole[] = [];

for (const role of roles) {
  const outputPath = join(outputDirectory, `${role}.webp`);
  if (existsSync(outputPath) && values.force !== true) {
    console.log(`${role}: exists, skipped (pass --force to redraw)`);
    continue;
  }

  const body: ImageCompletionBody = {
    model: MODEL_PIPELINE_ROLE_AVATAR,
    messages: [
      {
        role: MessageRole.User,
        content: `${AVATAR_STYLE}\n\nSubject: ${AVATAR_SUBJECTS[role]}`,
      },
    ],
    modalities: ["image", "text"],
    image_config: { aspect_ratio: "1:1" },
  };

  try {
    const completion = openRouterImageCompletionSchema.parse(
      await openrouter.post("/chat/completions", { body }),
    );
    const dataUrl =
      completion.choices[0]?.message.images[0]?.image_url.url ?? "";
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);

    await sharp(Buffer.from(base64, "base64"))
      .resize(AVATAR_PIXELS, AVATAR_PIXELS, { fit: "cover" })
      .webp({ quality: AVATAR_WEBP_QUALITY })
      .toFile(outputPath);
    console.log(`${role}: wrote ${outputPath}`);
  } catch (error) {
    failedRoles.push(role);
    console.error(
      `${role}: failed, ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

if (failedRoles.length > 0) {
  console.error(
    `\nFailed: ${failedRoles.join(", ")}. Re-run with --only=<role>.`,
  );
  process.exit(1);
}

export {};
