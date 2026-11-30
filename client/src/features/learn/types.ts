/**
 * The shape of one Learn topic, shared by the topic lists and the topic page. A topic is a
 * short article; its "Try it yourself" card opens the same example in the Explorer or on
 * the Encrypt page.
 */
import type { ReactNode } from 'react';
import type { ExplorerTab } from '../explorer/ExplorerContext.tsx';

/** Where a topic's "Try it yourself" button leads. */
export type TryIt =
  | {
      kind: 'explorer';
      /** Example curve loaded into the Explorer (an id from the presets). */
      preset: string;
      tab: ExplorerTab;
      /** The scalar k, when it differs from the preset's. */
      scalar?: string;
      /** The point Q, when it differs from the preset's. */
      Q?: [string, string];
      /** Part of the Explorer page to scroll to, such as "backwards". */
      anchor?: string;
      note: string;
      button: string;
    }
  | {
      kind: 'link';
      /** The address, for example /encrypt/key-exchange. */
      to: string;
      /** A worked example the target page loads when it opens. */
      example?: 'lecture' | 'pay-10';
      note: string;
      button: string;
    };

/** The groups of the side list, in order. */
export type TopicGroup = 'Curves and points' | 'Cryptography' | 'Practice';

/** One topic page. */
export interface LearnTopic {
  /** Last part of the address, as in /learn/point-addition. */
  slug: string;
  title: string;
  /** Short name for the side list. */
  short: string;
  group: TopicGroup;
  /** One or two sentences under the title. */
  summary: string;
  /** The "Try it yourself" card; none for a topic that is a tool itself. */
  tryIt?: TryIt;
  /** The page body. */
  body: () => ReactNode;
}
