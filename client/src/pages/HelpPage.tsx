/**
 * Help: getting started, questions and answers, troubleshooting, keyboard shortcuts, and
 * about the project (how it works, the security design, the limitations, who made it),
 * each on its own page with a side menu that becomes a drop-down on phones.
 */
import { Outlet } from 'react-router';
import { SideNavLayout, type SideNavItem } from '../components/layout/SideNavLayout.tsx';

/** The Help sections, in menu order. */
export const HELP_SECTIONS: readonly SideNavItem[] = [
  { to: '/help', label: 'Getting started' },
  { to: '/help/faq', label: 'Questions and answers' },
  { to: '/help/troubleshooting', label: 'Troubleshooting' },
  { to: '/help/shortcuts', label: 'Keyboard shortcuts' },
  { to: '/help/how-it-works', label: 'How it works', group: 'The project' },
  { to: '/help/security', label: 'Security design' },
  { to: '/help/limitations', label: 'Limitations' },
  { to: '/help/about', label: 'About' },
];

/** The Help area: the side menu and the chosen section. */
export function HelpPage() {
  return (
    <SideNavLayout title="Help" items={HELP_SECTIONS} testId="help">
      <Outlet />
    </SideNavLayout>
  );
}
