export function triggerDownload(href: string, filename?: string): void {
  const a = document.createElement('a');
  a.href = href;
  // Always mark as a download to avoid browser treating this as page navigation.
  a.download = filename ?? '';
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
