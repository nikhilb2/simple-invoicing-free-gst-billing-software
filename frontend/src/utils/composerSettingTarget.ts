/**
 * "Prices include GST · Change" opens More options and lands on the setting.
 * The tick looks like its neighbours, and focus set from code after a tap does
 * not match :focus-visible, so the landing is marked three ways (#1238): the row
 * is centred, it gets the existing `.deep-link-target` flash, and the tick gets
 * a focus ring that stays until focus moves on.
 */

export const SETTING_TARGET_CLASS = 'deep-link-target';
export const SETTING_FOCUS_CLASS = 'is-target-focus';

type ClassListLike = { add(name: string): void; remove(name: string): void };
type ListenerOptions = { once?: boolean };

export type SettingRowLike = {
  classList: ClassListLike;
  offsetWidth?: number;
  scrollIntoView(options: { block: 'center'; behavior: 'smooth' | 'auto' }): void;
  addEventListener(type: 'animationend', listener: () => void, options?: ListenerOptions): void;
};

export type SettingInputLike = {
  classList: ClassListLike;
  focus(options?: FocusOptions): void;
  addEventListener(type: 'blur', listener: () => void, options?: ListenerOptions): void;
};

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Centres `row`, flashes it, and focuses `input` with a visible ring.
 * Call after More options has rendered. A second call flashes the row again.
 */
export function revealComposerSetting(row: SettingRowLike, input: SettingInputLike, reduceMotion: boolean): void {
  row.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });

  // Restart the animation on a repeat tap: drop the class, force a reflow, add it back.
  row.classList.remove(SETTING_TARGET_CLASS);
  void row.offsetWidth;
  row.classList.add(SETTING_TARGET_CLASS);
  // The flash class comes off when its animation ends. With reduced motion there is
  // no animation, so the still ring stays until the tick loses focus (below).
  row.addEventListener('animationend', () => row.classList.remove(SETTING_TARGET_CLASS), { once: true });

  // The scroll is done above, so focus must not scroll again. `focusVisible` is not
  // honoured everywhere (Safari), hence the class fallback for the ring.
  input.classList.add(SETTING_FOCUS_CLASS);
  input.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  input.addEventListener(
    'blur',
    () => {
      input.classList.remove(SETTING_FOCUS_CLASS);
      if (reduceMotion) row.classList.remove(SETTING_TARGET_CLASS);
    },
    { once: true },
  );
}
