/** Build a URL under the deploy base path with exactly one "/" between base and path. */
export function dataUrl(path: string, base: string = import.meta.env.BASE_URL): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
