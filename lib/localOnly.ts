/** Authoring tools change files in the checkout, so they work only under `next dev`, from a page on this computer. */
export function canEdit(request: Request) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  return process.env.NODE_ENV === "development" && !!host &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    (origin === `http://${host}` || origin === `https://${host}`);
}
