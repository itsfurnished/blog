/** Site-relative covers (/images/blog/x.webp) are served from the app's public folder. */
export function imageSrc(url: string): string {
  return url.startsWith('/') ? `/site${url}` : url
}
