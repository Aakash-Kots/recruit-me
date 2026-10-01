import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { MODEL_SIMULATION_VOICE_SAMPLE } from "@/lib/constants/models";
import {
  SIMULATION_PERSONA_VOICES,
  SIMULATION_VOICE_PROVIDER_NAMES,
} from "@/lib/constants/simulations";
import { gemini } from "@/server/ai/gemini";

// Renders each caller voice's sample line into public/, where the voice picker
// and the candidate's speaker check play it. Gemini returns raw 16-bit PCM, so a
// WAV header is written around it rather than pulling in an encoder.

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SAMPLE_LINE =
  "Say this as a customer calling a support line, a little impatient but polite: Hi, yes, I'm calling about a charge on my card I don't recognise, and I'd really like it sorted today.";

// Gemini's TTS output rate when the mime type does not name one.
const DEFAULT_SAMPLE_RATE_HZ = 24_000;
const CHANNEL_COUNT = 1;
const BITS_PER_SAMPLE = 16;
const WAV_HEADER_BYTES = 44;
const PCM_FORMAT_TAG = 1;
const FMT_CHUNK_BYTES = 16;

const PUBLIC_DIRECTORY = join(process.cwd(), "public");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The sample rate an `audio/L16;rate=24000` style mime type names, or the TTS default. */
function readSampleRate(mimeType: string | undefined): number {
  const rate = mimeType?.match(/rate=(\d+)/)?.[1];
  return rate === undefined ? DEFAULT_SAMPLE_RATE_HZ : Number(rate);
}

/** Wrap mono 16-bit PCM in a RIFF/WAVE header. */
function toWav(pcm: Buffer, sampleRateHz: number): Buffer {
  const blockAlign = (CHANNEL_COUNT * BITS_PER_SAMPLE) / 8;
  const header = Buffer.alloc(WAV_HEADER_BYTES);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(WAV_HEADER_BYTES - 8 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(FMT_CHUNK_BYTES, 16);
  header.writeUInt16LE(PCM_FORMAT_TAG, 20);
  header.writeUInt16LE(CHANNEL_COUNT, 22);
  header.writeUInt32LE(sampleRateHz, 24);
  header.writeUInt32LE(sampleRateHz * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(BITS_PER_SAMPLE, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { only: { type: "string" } },
  strict: true,
});

if (gemini === null) {
  console.error("GEMINI_API_KEY is not set.");
  process.exit(1);
}
const client = gemini;

const options = SIMULATION_PERSONA_VOICES.filter(
  (option) => values.only === undefined || option.voice === values.only,
);
if (options.length === 0) {
  console.error(
    `No voice named ${values.only}. Choose from: ${SIMULATION_PERSONA_VOICES.map((option) => option.voice).join(", ")}`,
  );
  process.exit(1);
}

for (const option of options) {
  const providerVoice = SIMULATION_VOICE_PROVIDER_NAMES[option.voice];
  const response = await client.models.generateContent({
    model: MODEL_SIMULATION_VOICE_SAMPLE,
    contents: [{ role: "user", parts: [{ text: SAMPLE_LINE }] }],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: providerVoice } },
      },
    },
  });
  const audio = response.candidates?.[0]?.content?.parts?.find(
    (part) => part.inlineData?.data !== undefined,
  )?.inlineData;
  if (audio?.data === undefined) {
    console.error(
      `${option.voice} (${providerVoice}): the response carried no audio.`,
    );
    process.exit(1);
  }

  const outputPath = join(PUBLIC_DIRECTORY, option.sampleUrl);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    toWav(Buffer.from(audio.data, "base64"), readSampleRate(audio.mimeType)),
  );
  console.log(`${option.voice} (${providerVoice}) → ${option.sampleUrl}`);
}
