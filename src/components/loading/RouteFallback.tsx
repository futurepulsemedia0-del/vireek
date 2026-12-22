/** marketing → signal · app / portal → pulse · data → network. Kept so existing callers stay unchanged. */
export type RouteFallbackVariant = 'marketing' | 'app' | 'portal' | 'data';

interface RouteFallbackProps {
  variant?: RouteFallbackVariant;
  fullScreen?: boolean;
  immediate?: boolean;
}

/** Route and auth loading shows nothing, by design. */
export function RouteFallback(_props: RouteFallbackProps) {
  return null;
}
