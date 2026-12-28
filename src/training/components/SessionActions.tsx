import type { PointerEvent, ReactNode } from "react";

/**
 * The buttons at the head of a session's page: round icons that open out into
 * their names under the pointer or the keyboard (`.session-actions`).
 *
 * One that has opened stays open until the pointer leaves the whole row. Closing
 * as it moved on would slide the buttons after it back under the pointer, and
 * the click would land on the wrong one.
 */
export function SessionActions({ className, children }: { className: string; children: ReactNode }) {
  const close = (event: PointerEvent<HTMLDivElement>) => {
    for (const button of event.currentTarget.querySelectorAll<HTMLElement>("[data-open]")) {
      delete button.dataset.open;
    }
  };
  const open = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    // A dialog one of the buttons opened is a child here in React and elsewhere
    // in the page: the pointer reaching it has left the row, and no leave says so.
    if (!event.currentTarget.contains(target)) return close(event);
    const button = target.closest("button");
    if (button?.parentElement === event.currentTarget) button.dataset.open = "";
  };
  return (
    <div className={`${className} session-actions`} onPointerOver={open} onPointerLeave={close}>
      {children}
    </div>
  );
}
