export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // firefox isn't done with it yet
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
