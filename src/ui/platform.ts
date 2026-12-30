/** Hands a text file to the user. */
export async function saveFile(name: string, text: string, type: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Embedded pages usually can't download files. */
export const canSaveFiles = window.self === window.top;
