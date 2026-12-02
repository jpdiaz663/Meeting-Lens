export function isPinnedToLatest(
  element: { scrollHeight: number; scrollTop: number; clientHeight: number },
  threshold = 48,
): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= threshold;
}
