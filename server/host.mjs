export function hostnameOf(header) {
  try {
    return new URL(`http://${header || ''}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}
