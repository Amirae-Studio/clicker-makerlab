import type { ComponentProps } from "react";

/** next/image for the MakerLab build. Every image in the studio is unoptimized already. */
export default function Image({ unoptimized, alt, ...props }: ComponentProps<"img"> & { unoptimized?: boolean }) {
  void unoptimized;
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt={alt} loading="lazy" decoding="async" {...props} />;
}
