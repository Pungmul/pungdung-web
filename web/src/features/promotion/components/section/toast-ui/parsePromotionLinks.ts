const linkPattern =
  /(?:https?:\/\/|www\.)[^\s<>"']+|\b[\w.+-]+@(?:[\w-]+\.)+[\w-]+/gi;

function trimLinkEnd(value: string) {
  let text = value.replace(/[.,!?;:。？！…’”]+$/u, "");
  const trailing = text.match(/\)+$/)?.[0];
  if (trailing) {
    const extra = text.split(")").length - text.split("(").length;
    if (extra > 0) text = text.slice(0, -Math.min(extra, trailing.length));
  }

  // 한글 경로와 검색어는 유지하고 영문 주소에 붙은 조사만 분리한다.
  return text.replace(/([a-z0-9/_-])(?:에서|으로|로|에|을|를)$/i, "$1");
}

function getWebUrl(text: string) {
  const url = /^www\./i.test(text) ? `https://${text}` : text;
  try {
    return new URL(url).hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

export function parsePromotionLinks(content: string) {
  const links: { url: string; text: string; range: [number, number] }[] = [];

  for (const match of content.matchAll(linkPattern)) {
    const start = match.index;
    const value = match[0];
    const isWebLink = /^(?:https?:\/\/|www\.)/i.test(value);
    const text = isWebLink ? trimLinkEnd(value) : value;
    const url = isWebLink ? getWebUrl(text) : `mailto:${text}`;
    if (url) links.push({ url, text, range: [start, start + text.length - 1] });
  }

  return links;
}
