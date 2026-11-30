/**
 * A page with its own list of sections: a menu at the side on wide screens and a drop-down
 * on phones, next to the section being read. Help and Learn use it, so moving around both
 * works the same way.
 */
import { useId, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { cx } from '../../lib/cx.ts';
import { SelectField } from '../ui/SelectField.tsx';

/** One entry of the side menu. */
export interface SideNavItem {
  /** The address of the section. */
  to: string;
  label: string;
  /** Optional group heading shown above this entry (the first entry of each group). */
  group?: string;
}

interface SideNavLayoutProps {
  /** Name of the whole area, shown above the menu, for example "Help". */
  title: string;
  items: readonly SideNavItem[];
  children: ReactNode;
  /** Hook for browser tests. */
  testId?: string;
}

/**
 * Split the entries into runs for the drop-down: entries before the first group heading
 * stand alone, and each heading starts a run that lasts until the next one.
 *
 * @param items - the menu entries, in order.
 * @returns the runs, each with its group name (or none) and its entries.
 */
function dropDownGroups(
  items: readonly SideNavItem[],
): Array<{ group: string | null; items: SideNavItem[] }> {
  const parts: Array<{ group: string | null; items: SideNavItem[] }> = [];
  for (const item of items) {
    const last = parts[parts.length - 1];
    if (item.group || !last) parts.push({ group: item.group ?? null, items: [item] });
    else last.items.push(item);
  }
  return parts;
}

/** The layout: side menu (or drop-down) and the section itself. */
export function SideNavLayout({ title, items, children, testId }: SideNavLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const selectId = useId();
  // The entry for this address; trailing slashes do not matter.
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const current = items.find((item) => item.to === path) ?? items[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-10" data-testid={testId}>
      <div className="min-w-0">
        <div className="lg:hidden">
          <SelectField
            id={selectId}
            label={`${title}: choose a section`}
            value={current?.to ?? ''}
            onChange={(to) => navigate(to)}
          >
            {dropDownGroups(items).map((part) =>
              part.group ? (
                <optgroup key={part.group} label={part.group}>
                  {part.items.map((item) => (
                    <option key={item.to} value={item.to}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ) : (
                part.items.map((item) => (
                  <option key={item.to} value={item.to}>
                    {item.label}
                  </option>
                ))
              ),
            )}
          </SelectField>
        </div>
        <nav aria-label={title} className="sticky top-20 hidden lg:block">
          <p className="mb-2 px-3 text-xs font-semibold tracking-wide text-muted uppercase">
            {title}
          </p>
          <ul className="space-y-0.5">
            {items.map((item) => (
              <li key={item.to}>
                {item.group && (
                  <p className="mt-4 mb-1 px-3 text-xs font-semibold text-muted">{item.group}</p>
                )}
                <NavLink
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    cx(
                      'block rounded-lg px-3 py-2 text-sm transition-colors',
                      isActive
                        ? 'bg-primary-soft font-medium text-primary'
                        : 'text-ink-soft hover:bg-sunken hover:text-ink',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
