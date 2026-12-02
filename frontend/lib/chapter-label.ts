export function chapterTitle(number: number, title: string) {
  let text = title.trim();
  const chapterPrefix = /^chapter\s+(\d+(?:\.\d+)?)(?:\s*[:.·–—-]\s*|$)/i;
  let prefix = chapterPrefix.exec(text);
  while (prefix && Number(prefix[1]) === number) {
    text = text.slice(prefix[0].length);
    prefix = chapterPrefix.exec(text);
  }
  return `Chapter ${number}${text ? ` · ${text}` : ""}`;
}
