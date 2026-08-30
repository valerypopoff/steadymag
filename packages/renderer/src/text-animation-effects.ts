import type { WidgetAnimationAction, WidgetAnimationPreset, WidgetAnimationTrigger } from "@steadymag/document-model";

interface AnimatedTextElement extends HTMLElement {
  dataset: DOMStringMap & {
    smTextAnimation?: string;
    smTextAnimationActions?: string;
    smTextAnimationTrigger?: string;
  };
}

type AnimationDescription =
  | { kind: "preset"; preset: WidgetAnimationPreset; trigger: WidgetAnimationTrigger }
  | { actions: readonly WidgetAnimationAction[]; kind: "timeline"; trigger: WidgetAnimationTrigger };

const animationTriggers = new Set<WidgetAnimationTrigger>(["load", "scroll", "hover", "click"]);
const animationPresets = new Set<WidgetAnimationPreset>(["fade-scale", "fade-in", "scale-big", "move-fade", "pulse", "rotate"]);
const actionKinds = new Set<WidgetAnimationAction["kind"]>(["move", "opacity", "rotate", "scale"]);
const activeTimelineSessions = new WeakMap<AnimatedTextElement, { animations: Set<Animation>; cancelled: boolean }>();

const isFiniteNumber = (value: unknown, minimum: number, maximum: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum;

/** Treat persisted attributes as untrusted presentation data, even though the
 * document schema already bounds them before they reach the renderer. */
const animationActionFor = (value: unknown): WidgetAnimationAction | null => {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (!actionKinds.has(candidate.kind as WidgetAnimationAction["kind"])) return null;
  if (candidate.kind === "move" && isFiniteNumber(candidate.x, -2_000, 2_000) && isFiniteNumber(candidate.y, -2_000, 2_000)) return { kind: "move", x: candidate.x, y: candidate.y };
  if (candidate.kind === "opacity" && isFiniteNumber(candidate.opacity, 0, 100)) return { kind: "opacity", opacity: candidate.opacity };
  if (candidate.kind === "rotate" && isFiniteNumber(candidate.degrees, -3_600, 3_600)) return { kind: "rotate", degrees: candidate.degrees };
  if (candidate.kind === "scale" && isFiniteNumber(candidate.percent, 1, 1_000)) return { kind: "scale", percent: candidate.percent };
  return null;
};

const timelineActionsFor = (serialized: string | undefined): readonly WidgetAnimationAction[] | null => {
  if (!serialized || serialized.length > 8_192) return null;
  try {
    const source: unknown = JSON.parse(serialized);
    if (!Array.isArray(source) || source.length === 0 || source.length > 32) return null;
    const actions = source.map(animationActionFor);
    return actions.every((action): action is WidgetAnimationAction => action !== null) ? actions : null;
  } catch {
    return null;
  }
};

const animationFor = (element: AnimatedTextElement): AnimationDescription | null => {
  const trigger = element.dataset.smTextAnimationTrigger as WidgetAnimationTrigger | undefined;
  if (!trigger || !animationTriggers.has(trigger)) return null;
  if (element.dataset.smTextAnimation === "timeline") {
    const actions = timelineActionsFor(element.dataset.smTextAnimationActions);
    return actions ? { actions, kind: "timeline", trigger } : null;
  }
  const preset = element.dataset.smTextAnimation as WidgetAnimationPreset | undefined;
  return preset && animationPresets.has(preset) ? { kind: "preset", preset, trigger } : null;
};

const replayPreset = (element: AnimatedTextElement): void => {
  element.classList.remove("is-sm-animated");
  // Force a new animation timeline without changing any author geometry.
  void element.offsetWidth;
  element.classList.add("is-sm-animated");
  // Animation declarations outrank ordinary inline presentation styles. Clear
  // the replay class at its terminal frame so a later visitor drag (or the
  // widget's own authored opacity/transform) is never held by fill-mode CSS.
  const clear = (): void => element.classList.remove("is-sm-animated");
  element.addEventListener("animationend", clear, { once: true });
  element.addEventListener("animationcancel", clear, { once: true });
};

const timelineKeyframes = (element: AnimatedTextElement, action: WidgetAnimationAction): Keyframe[] => {
  if (action.kind === "move") return [{ translate: `${action.x}px ${action.y}px` }, { translate: "0px 0px" }];
  if (action.kind === "opacity") return [{ opacity: action.opacity / 100 }, { opacity: element.style.opacity || "1" }];
  if (action.kind === "rotate") return [{ rotate: `${action.degrees}deg` }, { rotate: "0deg" }];
  return [{ scale: String(action.percent / 100) }, { scale: "1" }];
};

/**
 * Web Animations uses individual transform properties (translate, rotate,
 * scale), leaving the widget's authored `transform`—rotation and flips—and
 * visitor drag translation untouched. Each action gives up its fill frame
 * before the next starts, then the last action restores the authored state.
 */
const replayTimeline = (element: AnimatedTextElement, actions: readonly WidgetAnimationAction[]): void => {
  const previous = activeTimelineSessions.get(element);
  if (previous) {
    previous.cancelled = true;
    for (const animation of previous.animations) animation.cancel();
  }
  if (typeof element.animate !== "function") return;

  const session = { animations: new Set<Animation>(), cancelled: false };
  activeTimelineSessions.set(element, session);
  const run = (index: number): void => {
    if (session.cancelled) return;
    if (index >= actions.length) {
      if (activeTimelineSessions.get(element) === session) activeTimelineSessions.delete(element);
      return;
    }
    const animation = element.animate(timelineKeyframes(element, actions[index]!), {
      duration: 560,
      easing: "cubic-bezier(.2,.7,.2,1)",
      fill: "both"
    });
    session.animations.add(animation);
    let settled = false;
    const settle = (): void => {
      if (settled || session.cancelled) return;
      settled = true;
      session.animations.delete(animation);
      animation.cancel();
      run(index + 1);
    };
    animation.addEventListener("finish", settle, { once: true });
    animation.addEventListener("cancel", () => { session.animations.delete(animation); }, { once: true });
  };
  run(0);
};

const replay = (element: AnimatedTextElement, animation: AnimationDescription): void => {
  if (animation.kind === "preset") replayPreset(element);
  else replayTimeline(element, animation.actions);
};

const reducedMotion = (ownerWindow: Window | null): boolean =>
  ownerWindow?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * Applies root Text animation effects. Load and Scroll run once per rendered
 * page; Hover and Click replay. The old preset CSS stays fast and declarative,
 * while ordered action timelines use Web Animations to avoid synthesizing
 * brittle dynamic keyframe stylesheets.
 */
export const attachTextAnimationEffects = (ownerDocument?: Document): (() => void) => {
  const documentForViewer = ownerDocument ?? globalThis.document;
  if (!documentForViewer) return () => {};
  const elements = [...documentForViewer.querySelectorAll<AnimatedTextElement>("[data-sm-text-animation]")]
    .flatMap((element) => {
      const animation = animationFor(element);
      return animation ? [{ animation, element }] : [];
    });
  const ownerWindow = documentForViewer.defaultView;
  if (reducedMotion(ownerWindow)) return () => {};
  const cancelFrames: number[] = [];
  const observers: IntersectionObserver[] = [];
  const removeHoverListeners: (() => void)[] = [];

  for (const { animation, element } of elements) {
    if (animation.trigger === "load") {
      const frame = ownerWindow?.requestAnimationFrame(() => replay(element, animation));
      if (frame !== undefined) cancelFrames.push(frame);
      else replay(element, animation);
      continue;
    }
    if (animation.trigger === "scroll") {
      const Observer = ownerWindow?.IntersectionObserver ?? globalThis.IntersectionObserver;
      if (Observer) {
        const observer = new Observer((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            replay(element, animation);
            observer.unobserve(element);
          }
        }, { threshold: 0.16 });
        observer.observe(element);
        observers.push(observer);
      } else {
        replay(element, animation);
      }
      continue;
    }
    // Preset hover remains CSS-only. Timelines need a listener because their
    // action values are deliberate per-project numbers rather than keyframes.
    if (animation.trigger === "hover" && animation.kind === "timeline") {
      const onPointerEnter = (): void => replay(element, animation);
      element.addEventListener("pointerenter", onPointerEnter);
      removeHoverListeners.push(() => element.removeEventListener("pointerenter", onPointerEnter));
    }
  }

  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest("a")) return;
    const element = typeof target?.closest === "function"
      ? target.closest<AnimatedTextElement>("[data-sm-text-animation-trigger='click']")
      : null;
    const animation = element ? animationFor(element) : null;
    if (element && animation?.trigger === "click") replay(element, animation);
  };
  documentForViewer.addEventListener("click", onClick);
  return () => {
    documentForViewer.removeEventListener("click", onClick);
    for (const frame of cancelFrames) ownerWindow?.cancelAnimationFrame(frame);
    for (const observer of observers) observer.disconnect();
    for (const remove of removeHoverListeners) remove();
    for (const { element } of elements) {
      const session = activeTimelineSessions.get(element);
      if (!session) continue;
      session.cancelled = true;
      for (const animation of session.animations) animation.cancel();
      activeTimelineSessions.delete(element);
    }
  };
};
