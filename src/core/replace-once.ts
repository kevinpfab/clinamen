// Patches a shader that belongs to three. Throws if the text to replace is
// gone, because a plain replace would then quietly do nothing.
export function replaceOnce(source: string, search: string, replacement: string) {
  if (!source.includes(search)) {
    throw new Error(`Shader is missing "${search}".`);
  }
  return source.replace(search, () => replacement);
}
