import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { RECORDING_CALIBRATION_FIXTURES_DIR } from "@/lib/constants/recording-observations";
import { recordingCalibrationFixtureSchema } from "@/lib/schemas";
import type { RecordingCalibrationFixtureFile } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Loader */
// /////////////////////////////////////////////

// Every file is validated before any is used, and every issue reported: labels are
// written by hand, and a bad one would score the prompt against a wrong answer.
/** Read and validate every hand-labelled recording fixture, in name order. */
export async function loadRecordingCalibrationFixtures(): Promise<
  RecordingCalibrationFixtureFile[]
> {
  if (!existsSync(RECORDING_CALIBRATION_FIXTURES_DIR)) return [];
  const paths = (
    await Array.fromAsync(
      new Bun.Glob("*.json").scan({ cwd: RECORDING_CALIBRATION_FIXTURES_DIR }),
    )
  ).toSorted();

  const loaded = await Promise.all(
    paths.map(async (path) => {
      const fullPath = join(RECORDING_CALIBRATION_FIXTURES_DIR, path);
      const parsed = recordingCalibrationFixtureSchema.safeParse(
        await Bun.file(fullPath).json(),
      );
      return { name: basename(path, ".json"), fullPath, parsed };
    }),
  );

  const problems = loaded.flatMap(({ fullPath, parsed }) =>
    parsed.success
      ? []
      : parsed.error.issues.map(
          (issue) => `  ${fullPath} ${issue.path.join(".")}: ${issue.message}`,
        ),
  );
  if (problems.length > 0) {
    throw new Error(
      `Recording calibration fixtures are invalid:\n${problems.join("\n")}`,
    );
  }

  return loaded.flatMap(({ name, parsed }) =>
    parsed.success ? [{ name, fixture: parsed.data }] : [],
  );
}
