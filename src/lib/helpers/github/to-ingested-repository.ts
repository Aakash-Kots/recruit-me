import type {
  GithubRepositoryNode,
  IngestedRepository,
} from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Map a repository node to the row shape, flattening topics and languages. */
export function toIngestedRepository(
  node: GithubRepositoryNode,
): IngestedRepository {
  return {
    githubRepoId: String(node.databaseId),
    ownerLogin: node.owner.login,
    name: node.name,
    description: node.description,
    isFork: node.isFork,
    isPrivate: node.isPrivate,
    isArchived: node.isArchived,
    stargazerCount: node.stargazerCount,
    primaryLanguage: node.primaryLanguage?.name ?? null,
    topics: node.repositoryTopics.nodes.map((entry) => entry.topic.name),
    pushedAt: node.pushedAt === null ? null : new Date(node.pushedAt),
    languages: node.languages.edges.map((edge) => ({
      language: edge.node.name,
      byteCount: edge.size,
    })),
  };
}
