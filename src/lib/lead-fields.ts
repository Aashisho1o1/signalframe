export const leadOutcomes = ["Reached the right person", "Follow-up agreed", "No answer", "Wrong person", "Not interested"]

export function calendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// Sites that host pages for many companies. The hostname alone doesn't identify one.
const sharedHosts = [
  "facebook.com", "instagram.com", "linkedin.com", "google.com", "goo.gl", "g.page", "yelp.com", "angi.com",
  "bbb.org", "nextdoor.com", "thumbtack.com", "houzz.com", "yellowpages.com", "craigslist.org", "indeed.com",
  "ziprecruiter.com", "glassdoor.com", "greenhouse.io", "lever.co", "workable.com",
]

function websiteKey(url: URL, host: string) {
  const shared = sharedHosts.find(site => host === site || host.endsWith(`.${site}`))
  if (!shared) return host
  const path = url.pathname.replace(/\/+$/, "").toLowerCase()
  // Only parameters that identify a page; tracking parameters are ignored.
  const page = ["id", "jk", "cid"].flatMap(name => url.searchParams.has(name) ? [`${name}=${url.searchParams.get(name)}`] : []).join("&")
  return path || page ? `${shared}${path}${page && `?${page}`}` : null
}

export function companyWebsite(value: string) {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`)
    const host = url.hostname.replace(/^www\./, "").replace(/\.$/, "")
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z](?:[a-z\d-]*[a-z\d])?$/i.test(host)) return null
    const domain = websiteKey(url, host)
    return domain ? { domain, url: url.href } : null
  } catch { return null }
}

export function companyIdentity(name: string, place: string) {
  return [name, place].map(value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).join(":")
}

const stateCodes = new Set(("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH " +
  "OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY").split(" "))

/** Normalizes "Tampa FL" or "tampa, fl" to a "City, ST" form the state filter can read. */
export function companyPlace(value: string) {
  const match = /^(.*[^\s,])[\s,]+([a-z]{2})$/i.exec(value.trim())
  const state = match?.[2].toUpperCase() ?? ""
  return match && stateCodes.has(state) ? `${match[1]}, ${state}` : null
}

/** The latest calendar date it can be anywhere, so a seller ahead of UTC isn't rejected. */
export function latestToday(now = new Date()) {
  return new Date(now.getTime() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10)
}
