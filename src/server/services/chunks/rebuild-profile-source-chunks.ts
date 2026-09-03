import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildClaimStatementChunk } from "@/lib/helpers/chunks/build-claim-statement-chunk";
import { buildRepositorySummaryChunk } from "@/lib/helpers/chunks/build-repository-summary-chunk";
import { buildResumeExperienceChunk } from "@/lib/helpers/chunks/build-resume-experience-chunk";
import { buildResumeSummaryChunk } from "@/lib/helpers/chunks/build-resume-summary-chunk";
import { selectClaimsForChunking } from "@/lib/helpers/chunks/select-claims-for-chunking";
import type { BuiltChunk, ChunkRebuildCounts } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  githubAccount,
  githubRepository,
  githubRepositoryLanguage,
  profileChunk,
  profileClaim,
  resume,
  resumeEducation,
  resumeExperience,
  resumeSkill,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RebuildProfileSourceChunksInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

type ResumeChunkBuild = {
  chunks: BuiltChunk[];
  cappedCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Only the types this rebuild produces are pruned. Commit clusters are written by
// a different step and would otherwise be deleted every run.
const REBUILT_CHUNK_TYPES = [
  ChunkType.ResumeExperience,
  ChunkType.ResumeSummary,
  ChunkType.RepoSummary,
  ChunkType.ClaimStatement,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function buildResumeChunks(
  database: DbOrTransaction,
  candidateProfileId: string,
): Promise<ResumeChunkBuild> {
  const [active] = await database
    .select({ id: resume.id })
    .from(resume)
    .where(
      and(
        eq(resume.candidateProfileId, candidateProfileId),
        eq(resume.isActive, true),
      ),
    )
    .limit(1);

  if (!active) return { chunks: [], cappedCount: 0 };

  const [experiences, skills, education, claims] = await Promise.all([
    database
      .select()
      .from(resumeExperience)
      .where(eq(resumeExperience.resumeId, active.id))
      .orderBy(asc(resumeExperience.displayOrder)),
    database
      .select()
      .from(resumeSkill)
      .where(eq(resumeSkill.resumeId, active.id)),
    database
      .select()
      .from(resumeEducation)
      .where(eq(resumeEducation.resumeId, active.id)),
    // Filtered on the candidate, which is the indexed column, and narrowed to the
    // active resume so a rebuild racing a re-parse cannot chunk a dead claim.
    database
      .select({
        id: profileClaim.id,
        resumeExperienceId: profileClaim.resumeExperienceId,
        statement: profileClaim.statement,
        subject: profileClaim.subject,
        assertedUntil: profileClaim.assertedUntil,
        isCurrent: profileClaim.isCurrent,
      })
      .from(profileClaim)
      .where(
        and(
          eq(profileClaim.candidateProfileId, candidateProfileId),
          eq(profileClaim.resumeId, active.id),
        ),
      ),
  ]);

  const normalizedSkillNames = [
    ...new Set(skills.map((skill) => skill.normalizedName)),
  ];

  // One instant for the whole rebuild, so two ongoing roles on the same resume
  // cannot be dated against clocks a few milliseconds apart.
  const now = new Date();

  const claimSelection = selectClaimsForChunking({ claims, experiences });

  return {
    chunks: [
      ...experiences.map((experience) =>
        buildResumeExperienceChunk({ experience, normalizedSkillNames, now }),
      ),
      buildResumeSummaryChunk({
        resumeId: active.id,
        skillNames: skills.map((skill) => skill.name),
        normalizedSkillNames,
        roles: experiences.map((experience) => ({
          title: experience.title,
          companyName: experience.companyName,
        })),
        education,
      }),
      ...claimSelection.selected.map((pair) =>
        buildClaimStatementChunk({ pair, normalizedSkillNames, now }),
      ),
    ],
    cappedCount: claimSelection.cappedCount,
  };
}

// Forks are someone else's work, and private repository names and descriptions
// would be published to recruiters by the chunk text itself. Verification still
// reads both, because it never renders them verbatim.
async function buildRepositoryChunks(
  database: DbOrTransaction,
  candidateProfileId: string,
): Promise<BuiltChunk[]> {
  const repositories = await database
    .select({
      id: githubRepository.id,
      ownerLogin: githubRepository.ownerLogin,
      name: githubRepository.name,
      description: githubRepository.description,
      topics: githubRepository.topics,
      primaryLanguage: githubRepository.primaryLanguage,
      pushedAt: githubRepository.pushedAt,
      candidateCommitCount: githubRepository.candidateCommitCount,
    })
    .from(githubRepository)
    .innerJoin(
      githubAccount,
      eq(githubRepository.githubAccountId, githubAccount.id),
    )
    .where(
      and(
        eq(githubAccount.candidateProfileId, candidateProfileId),
        eq(githubRepository.isFork, false),
        eq(githubRepository.isPrivate, false),
      ),
    );

  if (repositories.length === 0) return [];

  const languageRows = await database
    .select()
    .from(githubRepositoryLanguage)
    .where(
      inArray(
        githubRepositoryLanguage.githubRepositoryId,
        repositories.map((repository) => repository.id),
      ),
    );

  return repositories.map((repository) =>
    buildRepositorySummaryChunk({
      ...repository,
      languages: languageRows.filter(
        (row) => row.githubRepositoryId === repository.id,
      ),
    }),
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rewrite a candidate's source-derived chunks and delete the ones no longer backed. */
export async function rebuildProfileSourceChunks(
  input: RebuildProfileSourceChunksInput,
): Promise<ChunkRebuildCounts> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const resumeBuild = await buildResumeChunks(
      transaction,
      input.candidateProfileId,
    );
    const built = [
      ...resumeBuild.chunks,
      ...(await buildRepositoryChunks(transaction, input.candidateProfileId)),
    ].filter((chunk) => chunk.content.trim().length > 0);

    if (built.length > 0) {
      await transaction
        .insert(profileChunk)
        .values(
          built.map((chunk) => ({
            candidateProfileId: input.candidateProfileId,
            chunkType: chunk.chunkType,
            sourceId: chunk.sourceId,
            content: chunk.content,
            embeddingVersion: CHUNK_EMBEDDING_VERSION,
            occurredAt: chunk.occurredAt,
            languages: chunk.languages,
            charCount: chunk.content.length,
          })),
        )
        .onConflictDoUpdate({
          target: [
            profileChunk.chunkType,
            profileChunk.sourceId,
            profileChunk.embeddingVersion,
          ],
          set: {
            content: sql`excluded.content`,
            occurredAt: sql`excluded.occurred_at`,
            languages: sql`excluded.languages`,
            charCount: sql`excluded.char_count`,
            // Keep the vector while the text is unchanged and drop it when the
            // text moves, so a resync re-embeds what changed and nothing else.
            embedding: sql`case when ${profileChunk.content} is distinct from excluded.content
                           then null else ${profileChunk.embedding} end`,
            embeddingModel: sql`case when ${profileChunk.content} is distinct from excluded.content
                                then null else ${profileChunk.embeddingModel} end`,
            // $onUpdate does not fire inside a conflict set clause.
            updatedAt: new Date(),
          },
        });
    }

    // Pruned per type rather than in one statement, so a source id live under one
    // type can never preserve a stale chunk under another.
    let prunedCount = 0;
    for (const chunkType of REBUILT_CHUNK_TYPES) {
      const liveSourceIds = built
        .filter((chunk) => chunk.chunkType === chunkType)
        .map((chunk) => chunk.sourceId);

      const pruned = await transaction
        .delete(profileChunk)
        .where(
          and(
            eq(profileChunk.candidateProfileId, input.candidateProfileId),
            eq(profileChunk.chunkType, chunkType),
            eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
            ...(liveSourceIds.length === 0
              ? []
              : [notInArray(profileChunk.sourceId, liveSourceIds)]),
          ),
        )
        .returning({ id: profileChunk.id });

      prunedCount += pruned.length;
    }

    return {
      writtenCount: built.length,
      prunedCount,
      cappedCount: resumeBuild.cappedCount,
    };
  });
}
