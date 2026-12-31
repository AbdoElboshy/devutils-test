/** Apply the deadline to both response headers and body consumption. */
export async function fetchApiResponse(url: string, init: RequestInit, timeoutMs: number): Promise<{ result: Response; bodyText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await fetch(url, { ...init, signal: controller.signal });
    const bodyText = await result.text();
    return { result, bodyText };
  } finally {
    clearTimeout(timer);
  }
}
