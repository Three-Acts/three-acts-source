/** A file as a `data:<mime>;base64,…` URL. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(`Unable to read ${file.name}.`));
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error(`Unable to read ${file.name}.`));
    };
    reader.readAsDataURL(file);
  });
}

/** A file's bytes as raw base64, without the `data:<mime>;base64,` prefix FileReader adds. */
export async function readFileAsBase64(file: File): Promise<string> {
  const result = await readFileAsDataUrl(file);
  const commaIndex = result.indexOf(",");
  return commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
}
