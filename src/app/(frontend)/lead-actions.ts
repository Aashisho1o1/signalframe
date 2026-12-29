"use server"

import { headers } from "next/headers"
import { getPayload } from "payload"
import config from "@/payload.config"
import type { Lead } from "@/payload-types"
import { calendarDate, companyIdentity, companyPlace, companyWebsite, latestToday, leadOutcomes } from "@/lib/lead-fields"

async function staff() {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  return { payload, user: user?.collection === "admins" ? user : null }
}

// Browsers submit line breaks as CRLF, which would count twice against the limits.
function field(form: FormData, name: string) {
  const value = form.get(name)
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : ""
}

function tooLong(form: FormData, limits: Record<string, [label: string, max: number]>) {
  for (const [name, [label, max]] of Object.entries(limits)) {
    if (field(form, name).length > max) return `${label} is too long. Keep it to ${max.toLocaleString("en-US")} characters.`
  }
}

const stepAfter: Record<string, number> = { open: 1, confirm: 2, call: 3 }

type Result = { ok: true; id?: Lead["id"] } | { ok: false; error: string; existing?: Lead["id"] }

export async function addLead(form: FormData): Promise<Result> {
  const { payload, user } = await staff()
  if (!user) return { ok: false, error: "Sign in as a workspace editor to save a company." }
  const long = tooLong(form, {
    name: ["Company name", 120], place: ["City and state", 98], trade: ["Trade", 80], website: ["Website", 500],
    phone: ["Phone", 40], ask: ["What to ask", 320], why: ["Why it’s worth a call", 1000],
  })
  if (long) return { ok: false, error: long }
  const name = field(form, "name")
  const place = companyPlace(field(form, "place"))
  const trade = field(form, "trade")
  const foundOn = field(form, "foundOn")
  const website = companyWebsite(field(form, "website"))
  const phone = field(form, "phone")
  if (!name || !field(form, "place") || !trade || !field(form, "website") || !calendarDate(foundOn)) {
    return { ok: false, error: "Enter the company name, city and state, trade, website and discovery date." }
  }
  if (!place) return { ok: false, error: "Enter the city and two-letter state, like Tampa, FL." }
  if (!website) return { ok: false, error: "Enter a valid link to the company’s website or its own page." }
  if (foundOn > latestToday()) return { ok: false, error: "The discovery date can’t be in the future." }
  if (phone && !/^\+?[\d ().-]{7,40}$/.test(phone)) return { ok: false, error: "Enter a valid phone number or leave it blank." }
  const findExisting = async () => (await payload.find({
    collection: "leads", user, overrideAccess: false, limit: 1, depth: 0,
    where: { or: [{ domain: { equals: website.domain } }, { nameKey: { equals: companyIdentity(name, place) } }] },
  })).docs[0]
  const duplicate = (lead: Lead): Result => ({ ok: false, existing: lead.id, error: `${lead.name} is already in your history. Its original discovery date hasn’t changed.` })
  try {
    const previous = await findExisting()
    if (previous) return duplicate(previous)
    const lead = await payload.create({
      collection: "leads", user, overrideAccess: false, depth: 0,
      data: { name, place, trade, website: website.url, foundOn, phone, ask: field(form, "ask"), why: field(form, "why"), status: "Queue", step: 0 },
    })
    return { ok: true, id: lead.id }
  } catch {
    const previous = await findExisting().catch(() => undefined)
    return previous ? duplicate(previous) : { ok: false, error: "Couldn’t save this company. Please try again." }
  }
}

export async function updateLead(id: Lead["id"], intent: string, form = new FormData()): Promise<Result> {
  const { payload, user } = await staff()
  if (!user) return { ok: false, error: "Sign in as a workspace editor to update this company." }
  try {
    const existing = await payload.findByID({ collection: "leads", id, user, overrideAccess: false, depth: 0 })
    // A repeated click on a step that's already done is not an error.
    if (existing.status === "Queue" && existing.step >= (stepAfter[intent] ?? Infinity)) return { ok: true, id }
    const data: Partial<Lead> = {}
    if (intent === "archive" && existing.status === "Queue") {
      data.status = "Ruled out"
      data.followUpOn = null
    } else if (intent === "return" && existing.status !== "Queue") {
      data.status = "Queue"
      data.step = Math.min(existing.step, 2)
    } else if (intent === "open" && existing.status === "Queue" && existing.step === 0) {
      data.step = 1
    } else if (intent === "confirm" && existing.status === "Queue" && existing.step === 1) {
      data.step = 2
    } else if (intent === "phone" && !existing.phone && existing.status === "Queue" && existing.step === 2) {
      const digits = field(form, "phone").replace(/\D/g, "")
      if (digits.length !== 10) return { ok: false, error: "Enter a 10-digit phone number." }
      data.phone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
    } else if (intent === "call" && existing.status === "Queue" && existing.step === 2 && existing.phone) {
      data.step = 3
    } else if (intent === "contact" && existing.status !== "Ruled out" && (existing.step === 3 || existing.status === "Worked")) {
      const contactedOn = field(form, "contactedOn")
      const outcome = field(form, "outcome") as NonNullable<Lead["contacts"]>[number]["outcome"]
      const followUpOn = field(form, "followUpOn")
      if (!calendarDate(contactedOn) || !leadOutcomes.includes(outcome) ||
        (followUpOn && (!calendarDate(followUpOn) || followUpOn < contactedOn))) {
        return { ok: false, error: "Choose a contact date and outcome. Follow-up can’t be before the contact date." }
      }
      if (contactedOn > latestToday()) return { ok: false, error: "The contact date can’t be in the future." }
      const long = tooLong(form, { notes: ["The note", 1200] })
      if (long) return { ok: false, error: long }
      // The form sends one ID per entry, so retrying a save replaces that entry instead of adding a second.
      const entryId = /^[a-f\d]{24}$/.exec(field(form, "entryId"))?.[0]
      const earlier = (existing.contacts ?? []).filter(contact => !entryId || contact.id !== entryId)
      data.status = "Worked"
      data.step = 3
      // A backdated entry without a follow-up leaves the one set by a later contact alone.
      if (followUpOn) data.followUpOn = followUpOn
      else if (earlier.every(contact => contact.contactedOn <= contactedOn)) data.followUpOn = null
      data.contacts = [...earlier, { ...(entryId && { id: entryId }), contactedOn, outcome, notes: field(form, "notes") }]
    } else if (intent === "clear-follow-up" && existing.followUpOn) {
      data.followUpOn = null
    } else {
      return { ok: false, error: "That action isn’t available at this stage. Refresh and try again." }
    }
    await payload.update({ collection: "leads", id, user, overrideAccess: false, depth: 0, data })
    return { ok: true, id }
  } catch {
    return { ok: false, error: "Couldn’t update this company. Please try again." }
  }
}
