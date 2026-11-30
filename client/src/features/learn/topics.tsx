/**
 * The Learn topics in reading order: four about the curve itself, five about cryptography,
 * and Test yourself to finish. The topic page (pages/LearnTopicPage.tsx) shows one at a
 * time with this list at the side. The topics' text lives in topicsBasics.tsx and
 * topicsCrypto.tsx.
 */
import type { SideNavItem } from '../../components/layout/SideNavLayout.tsx';
import { PracticeExercises } from '../practice/PracticeExercises.tsx';
import { BASICS_TOPICS } from './topicsBasics.tsx';
import { CRYPTO_TOPICS } from './topicsCrypto.tsx';
import type { LearnTopic } from './types.ts';

/** The last topic: exercises worked by hand and checked step by step. */
const TEST_YOURSELF: LearnTopic = {
  slug: 'test-yourself',
  title: 'Test yourself',
  short: 'Test yourself',
  group: 'Practice',
  summary:
    'Solve a small problem by hand, step by step. Type each answer, press Check, and the app tells you which step to look at first.',
  body: () => <PracticeExercises />,
};

/** Every topic, in reading order. */
export const LEARN_TOPICS: readonly LearnTopic[] = [
  ...BASICS_TOPICS,
  ...CRYPTO_TOPICS,
  TEST_YOURSELF,
];

/** The address of the first topic, where /learn leads. */
export const FIRST_TOPIC_PATH = `/learn/${LEARN_TOPICS[0]!.slug}`;

/** The side list: numbered entries, with a group heading above the first of each group. */
export const LEARN_NAV: readonly SideNavItem[] = LEARN_TOPICS.map((topic, index) => ({
  to: `/learn/${topic.slug}`,
  label: `${index + 1}. ${topic.short}`,
  ...(index === 0 || LEARN_TOPICS[index - 1]!.group !== topic.group ? { group: topic.group } : {}),
}));

/**
 * Find a topic by its address.
 *
 * @param slug - the last part of the address.
 * @returns the topic, or undefined when there is none with that slug.
 */
export function findTopic(slug: string | undefined): LearnTopic | undefined {
  return LEARN_TOPICS.find((topic) => topic.slug === slug);
}
