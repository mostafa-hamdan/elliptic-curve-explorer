/**
 * One Learn topic, such as /learn/point-addition: a short article with worked examples, a
 * card that opens the same example in the Explorer or on the Encrypt page, and links to
 * the previous and next topics. The list of topics sits at the side (a drop-down on
 * phones). The text lives in features/learn/.
 */
import { Link, useNavigate, useParams } from 'react-router';
import { SideNavLayout } from '../components/layout/SideNavLayout.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Icon } from '../components/ui/Icon.tsx';
import { useExplorer } from '../features/explorer/ExplorerContext.tsx';
import { LEARN_NAV, LEARN_TOPICS, findTopic } from '../features/learn/topics.tsx';
import type { TryIt } from '../features/learn/types.ts';
import { EXPLORER_PATH } from '../lib/paths.ts';
import { usePageTitle } from '../lib/usePageTitle.ts';
import { NotFoundPage } from './NotFoundPage.tsx';

/** The topic page; an unknown topic shows the usual "Page not found". */
export function LearnTopicPage() {
  const { topic: slug } = useParams();
  const topic = findTopic(slug);
  usePageTitle(topic ? topic.title : 'Page not found');
  const navigate = useNavigate();
  const explorer = useExplorer();

  if (!topic) return <NotFoundPage />;

  const index = LEARN_TOPICS.indexOf(topic);
  const previous = LEARN_TOPICS[index - 1];
  const next = LEARN_TOPICS[index + 1];

  /** Open the topic's example: load it into the Explorer, or go to the page it names. */
  function tryIt(target: TryIt) {
    if (target.kind === 'link') {
      navigate(target.to, target.example ? { state: { example: target.example } } : undefined);
      return;
    }
    explorer.applyPreset(target.preset);
    if (target.scalar !== undefined) explorer.setScalar(target.scalar);
    if (target.Q) explorer.setPoint('Q', { x: target.Q[0], y: target.Q[1], infinity: false });
    explorer.setTab(target.tab);
    navigate(target.anchor ? `${EXPLORER_PATH}#${target.anchor}` : EXPLORER_PATH);
  }

  return (
    <SideNavLayout title="Learn" items={LEARN_NAV} testId="learn">
      {/* The key starts each topic afresh, so the live pictures and labs never carry over. */}
      <article key={topic.slug} data-testid="learn-topic">
        <p className="text-note font-medium text-primary">
          Topic {index + 1} of {LEARN_TOPICS.length} · {topic.group}
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {topic.title}
        </h1>
        <p className="mt-3 max-w-prose text-lg text-ink-soft">{topic.summary}</p>

        {/* Running text stays at a comfortable line length; pictures and labs may be wider. */}
        <div className="mt-6 space-y-3 leading-relaxed text-ink-soft [&>p]:max-w-prose [&>ul]:max-w-prose">
          {topic.body()}
        </div>

        {topic.tryIt && (
          <Card className="mt-10 flex max-w-3xl flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-semibold text-ink">Try it yourself</p>
              <p className="text-sm text-muted">{topic.tryIt.note}</p>
            </div>
            <Button variant="primary" icon="play" onClick={() => tryIt(topic.tryIt!)}>
              {topic.tryIt.button}
            </Button>
          </Card>
        )}

        <nav
          aria-label="Previous and next topic"
          className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-2"
          data-testid="topic-pager"
        >
          {previous ? (
            <Link
              to={`/learn/${previous.slug}`}
              className="group rounded-xl border border-line bg-surface p-4 hover:border-primary/50"
            >
              <span className="flex items-center gap-1 text-note text-muted">
                <Icon name="chevronLeft" size={14} /> Previous
              </span>
              <span className="mt-1 block font-medium text-ink group-hover:text-primary">
                {previous.title}
              </span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link
              to={`/learn/${next.slug}`}
              className="group rounded-xl border border-line bg-surface p-4 text-right hover:border-primary/50"
            >
              <span className="flex items-center justify-end gap-1 text-note text-muted">
                Next <Icon name="chevronRight" size={14} />
              </span>
              <span className="mt-1 block font-medium text-ink group-hover:text-primary">
                {next.title}
              </span>
            </Link>
          )}
        </nav>
      </article>
    </SideNavLayout>
  );
}
