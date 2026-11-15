import type { CaseRow } from "./types";

const SUBJECTIVE = {
  questionId: "Q-CORR",
  kind: "subjective" as const,
  question:
    "Explain why 'correlation does not imply causation' and give one concrete example where the two diverge.",
  maxMarks: 6,
  rubric:
    "Explains that a correlation can be produced by a third variable or reverse causation (2)\nStates that causation requires evidence beyond co-movement (2)\nGives a concrete, correctly reasoned example (2)",
  criteria: [],
  checks: ["Mentions confounding or reverse causation", "Includes a specific example"],
  referenceAnswer:
    "Two variables can move together because a third variable drives both, because the effect runs backwards, or by coincidence. Causation needs evidence from controlled experiments or strong causal designs. Example: ice-cream sales correlate with drowning deaths, but hot weather drives both, so ice cream does not cause drowning.",
};

const FILE_UPLOAD = {
  questionId: "Q-STUDY",
  kind: "file_upload" as const,
  question:
    "Create a low-fidelity mobile design for a Study Planner app that helps college students organise coursework. Submit your Figma file and screenshots.",
  maxMarks: 40,
  rubric:
    "# Study Planner App Rubric (40 Marks)\n\n## 1. Welcome Screen — 10 Marks\n**App icon (2)** — centred, clear, visually prominent.\n**App name and tagline (2)** — both present, tagline below the name.\n**Info box with app message (3)** — highlighted and clearly placed.\n**“Start Planning” button (3)** — correct label, blue fill, white text, centred.\n\n## 2. Login Screen — 8 Marks\n**Heading “Welcome Back, Scholar!” (1)**\n**Login form (4)** — email, password and login button with correct placeholders.\n**Signup prompt + social icons (3)** — Google and Apple icons clearly visible.\n\n## 3. Study Input Screen — 10 Marks\n**Heading “Add Today’s Plan” (1)**\n**Input fields (6)** — subject, duration, topic covered, priority, all labelled.\n**Primary action (3)** — save/add button obvious and reachable.\n\n## 4. Layout and hierarchy — 7 Marks\nConsistent grids, spacing and type scale across all three screens.\n\n## 5. Polish — 5 Marks\nVisual consistency of icons, colour and alignment.",
  criteria: [
    { label: "Welcome screen", marks: 10 },
    { label: "Login screen", marks: 8 },
    { label: "Study input screen", marks: 10 },
    { label: "Layout and hierarchy", marks: 7 },
    { label: "Polish", marks: 5 },
  ],
  checks: [
    "All three screens are present",
    "Design file link is publicly accessible",
    "Every input field has a visible label",
  ],
  referenceAnswer:
    "A complete low-fidelity flow: welcome, login and study input, built on one 8pt grid with a single primary action per screen.",
};

const VIDEO = {
  questionId: "Q-PRIORITY",
  kind: "video" as const,
  question:
    "In under 60 seconds, explain how you decide what to work on first when three urgent tasks land at once.",
  maxMarks: 5,
  rubric:
    "Names a concrete prioritisation method (2)\nApplies it to a real example (2)\nExplanation is structured and easy to follow (1)",
  criteria: [
    { label: "Names a concrete method", marks: 2 },
    { label: "Applies it to an example", marks: 2 },
    { label: "Structure and clarity", marks: 1 },
  ],
  checks: ["Names a method (not just 'I prioritise')", "Gives a real example"],
  referenceAnswer:
    "A strong answer names a method such as impact vs effort or deadline × impact, then walks through a specific week where it changed the order of work.",
};

const PROGRAMMING = {
  questionId: "Q-TWOSUM",
  kind: "programming_sf" as const,
  question:
    "Write a function twoSum(nums, target) that returns the indices of the two numbers that add up to target. Each input has exactly one solution and you may not use the same element twice.",
  maxMarks: 30,
  rubric:
    "Correctness across the test cases (20)\nHandles duplicates and negative numbers (5)\nRuns in O(n) time (5)",
  criteria: [
    { label: "Correctness across test cases", marks: 20 },
    { label: "Edge cases: duplicates and negatives", marks: 5 },
    { label: "Linear time complexity", marks: 5 },
  ],
  checks: [
    "Returns indices, not values",
    "Does not reuse the same index",
    "Uses a single pass with a hash map",
  ],
  referenceAnswer:
    "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []",
};

const raw: Omit<CaseRow, "row">[] = [
  {
    ...SUBJECTIVE,
    caseId: "CORR-A1",
    candidateId: "Ananya",
    candidateAnswer:
      "Correlation means two variables move together; it does not tell you which one drives the other, or whether a third factor drives both. To claim causation you need evidence from an experiment or a strong causal design, not just co-movement. Example: ice-cream sales and drowning deaths rise together, but hot weather causes both, so ice cream is not the cause.",
    authorMarks: 6,
    authorReason:
      "Covers confounding and the evidence requirement, with a correct worked example.",
  },
  {
    ...SUBJECTIVE,
    caseId: "CORR-A2",
    candidateId: "Rahul",
    candidateAnswer:
      "Correlation does not imply causation because sometimes things just happen at the same time. For example, some people who eat carrots are good at maths, so carrots make you smart. You need more proof before saying one thing causes another.",
    authorMarks: 2,
    authorReason:
      "Recognises the slogan and asks for more proof, but the example is unsupported and no confounder or mechanism is explained.",
  },
  {
    ...FILE_UPLOAD,
    caseId: "STUDY-A1",
    candidateId: "Meera",
    candidateAnswer:
      "Figma file: https://www.figma.com/design/example/study-planner\n\nThree frames at 390×844. Welcome screen uses a centred icon, the name 'StudyFlow' with the tagline 'Plan less, finish more', a tinted info box and a full-width blue 'Start Planning' button. Login has both social icons and labelled email/password fields. Study input uses four stacked labelled fields with a sticky 'Add to today' button. Everything sits on an 8pt grid; type is 32/20/14 with one accent colour.",
    authorMarks: 31,
    authorReason:
      "Strong hierarchy and consistent grid. Lost marks on the info box, which is low contrast, and the login form, where the password placeholder is missing.",
  },
  {
    ...VIDEO,
    caseId: "PRIORITY-A1",
    candidateId: "Dev",
    candidateAnswer:
      "[00:00] I use impact against effort, then break ties with the deadline. [00:12] Last Tuesday I had a client bug, a deck due Friday and a hiring review. [00:25] The bug scored highest because it blocked a customer, so I fixed it first, then the deck because it was shared work, then the review. [00:44] Writing the scores down is the part that keeps me honest.",
    authorMarks: 4,
    authorReason:
      "Names impact vs effort, gives a real example with three competing tasks, and stays under a minute. Slightly rushed at the end.",
  },
  {
    ...PROGRAMMING,
    caseId: "TWOSUM-A1",
    candidateId: "Ishaan",
    candidateAnswer:
      "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []\n\n# single pass, O(n) time, O(n) space",
    authorMarks: 24,
    authorReason:
      "Correct on the main cases and linear, but fails the duplicate-value test case and returns [] instead of raising on an impossible input.",
  },
];

export const SAMPLE_ROWS: CaseRow[] = raw.map((r, i) => ({ ...r, row: i }));

export const TEMPLATE_HEADERS = [
  "case_id",
  "question_id",
  "question_type",
  "question",
  "max_marks",
  "rubric",
  "criteria",
  "checks",
  "reference_answer",
  "candidate_id",
  "candidate_answer",
  "author_marks",
  "author_reason",
] as const;

export function sampleAsRecords(): Record<string, string | number>[] {
  return SAMPLE_ROWS.map((r) => ({
    case_id: r.caseId,
    question_id: r.questionId,
    question_type: r.kind,
    question: r.question,
    max_marks: r.maxMarks,
    rubric: r.rubric,
    criteria: r.criteria.map((c) => `${c.label} | ${c.marks ?? ""}`).join("\n"),
    checks: r.checks.join("\n"),
    reference_answer: r.referenceAnswer,
    candidate_id: r.candidateId,
    candidate_answer: r.candidateAnswer,
    author_marks: r.authorMarks ?? "",
    author_reason: r.authorReason,
  }));
}
