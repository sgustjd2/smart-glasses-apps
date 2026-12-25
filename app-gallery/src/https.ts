/** https 주소만 돌려준다. 그 밖의 주소는 링크로도 QR로도 만들지 않는다. */
export function https(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return
  const parsed = new URL(url)
  return parsed.protocol === 'https:' ? parsed.href : undefined
}

/** 글을 https 주소와 나머지로 나눈다. 홀수 번째가 주소다. */
export const splitLinks = (text: string) => text.split(/(https:\/\/[\w\-.~/?#=&%]*[\w/])/)
