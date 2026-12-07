export const softwareEngineeringDomainId = "software-engineering";

export type DomainPhrase = {
  readonly phrase: string;
  readonly confusions: readonly string[];
  readonly support: readonly string[];
};

export type DomainVocabulary = {
  readonly id: string;
  readonly phrases: readonly DomainPhrase[];
};

const engineeringSupport = ["review", "merge", "branch", "commit", "repository", "code"] as const;

export const vocabularyDomains: readonly DomainVocabulary[] = [
  {
    id: softwareEngineeringDomainId,
    phrases: [
      {
        phrase: "pull request",
        confusions: ["pool request", "poll request"],
        support: engineeringSupport,
      },
      {
        phrase: "code review",
        confusions: ["cold review"],
        support: ["pull", "request", "merge", "branch", "commit", "repository"],
      },
      {
        phrase: "merge request",
        confusions: [],
        support: engineeringSupport,
      },
    ],
  },
];

export function findDomain(id: string): DomainVocabulary | undefined {
  return vocabularyDomains.find((domain) => domain.id === id);
}
