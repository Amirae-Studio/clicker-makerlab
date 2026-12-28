import { lazy, Suspense, type ComponentType, type ReactNode } from "react";

/** next/dynamic for the MakerLab build, which has no Next.js runtime. */
export default function dynamic<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  { loading }: { ssr?: boolean; loading?: () => ReactNode } = {},
) {
  const Component = lazy(load) as unknown as ComponentType<P>;
  return function Dynamic(props: P) {
    return <Suspense fallback={loading?.()}><Component {...props} /></Suspense>;
  };
}
