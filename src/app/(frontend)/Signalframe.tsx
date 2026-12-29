'use client'

import { useEffect, useReducer, useRef, useState, useSyncExternalStore, useTransition } from "react"
import { useRouter } from "next/navigation"
import { leadOutcomes } from "@/lib/lead-fields"
import type { Lead } from "@/payload-types"
import { DiscoveryHistory, dateLabel, dueCount, inputStyle, latestContact, saveStyle, type Contact, type Draft, type HistoryPlace, type HistoryView } from "./DiscoveryHistory"
import { updateLead } from "./lead-actions"

type Bucket = "Queue" | "Worked" | "Ruled out"
type Readiness = "Ready to call" | "Log result" | "Confirm source" | "Check first"
type Step = 0 | 1 | 2 | 3
type Company = {
  id: string
  name: string
  place: string
  trade: string
  site: string
  path: string
  phone?: string
  doubt?: string
  ask: string
  why: string
  quote: string
  date: string
  bucket: Bucket
  step: Step
  outcome?: string
  foundOn: string
  contacts?: Contact[]
  followUpOn?: string | null
  recordId?: Lead["id"]
  website?: string
}

const buckets: Bucket[] = ["Queue", "Worked", "Ruled out"]
const states: Readiness[] = ["Ready to call", "Log result", "Confirm source", "Check first"]
const steps = ["Open the source", "confirm it", "call", "log the result"]
const outcomes = leadOutcomes

function lead(id: string, name: string, place: string, trade: string, phone: string | undefined, path: string, ask: string, why: string, quote: string, options: Partial<Company> = {}): Company {
  return { id, name, place, trade, phone, site: `${id}.example`, path, ask, why, quote, date: "December 18, 2026", foundOn: "2026-12-28", bucket: "Queue", step: 0, ...options }
}

function savedCompany(doc: Lead): Company {
  const website = new URL(doc.website)
  return {
    id: String(doc.id), recordId: doc.id, name: doc.name, place: doc.place, trade: doc.trade, website: doc.website,
    site: doc.domain ?? website.hostname, path: doc.domain?.includes("/") ? "" : website.pathname, phone: doc.phone || undefined, ask: doc.ask || "", why: doc.why || "",
    quote: doc.sourceQuote || "", date: doc.sourceDate || "", doubt: doc.doubt || undefined, foundOn: doc.foundOn, contacts: doc.contacts ?? [], followUpOn: doc.followUpOn,
    bucket: doc.status, step: Math.max(0, Math.min(3, doc.step)) as Step,
    outcome: doc.status === "Ruled out" ? "Not a fit" : latestContact(doc.contacts ?? [])?.outcome,
  }
}

const seed = [
  lead("alderfinch", "Alder & Finch Electric", "Portland, OR", "Electrical", "(555) 010-0131", "/services", "What do you need from a site walk to price a panel upgrade?", "It writes panel upgrade estimates after visiting commercial sites.", "We inspect your existing panel before preparing a written estimate.", { step: 2 }),
  lead("northgatefire", "Northgate Fire Services", "Tampa, FL", "Fire protection", "(555) 010-0142", "/jobs", "How long does it take to get from an inspection report to a repair proposal?", "It is hiring an estimator to turn sprinkler inspection reports into repair proposals.", "Review inspection reports and technician notes to define the scope of repair work.", { date: "December 22, 2026" }),
  lead("harlowwater", "Harlow Water Works", "Dayton, OH", "Water systems", "(555) 010-0153", "/testing", "Who turns the backflow test results into a scope for repairs?", "It tests backflow assemblies and provides a repair estimate when they fail.", "If an assembly fails, we provide a written estimate for the needed repairs."),
  lead("corvanemechanical", "Corvane Mechanical", "Madison, WI", "HVAC", "(555) 010-0164", "/replacement", "What does your team record before sizing a rooftop replacement?", "It surveys rooftops and existing equipment before quoting replacements.", "Our team surveys existing rooftop units before sizing replacements."),
  lead("lanternrow", "Lantern Row Lighting", "Austin, TX", "Lighting", "(555) 010-0175", "/retrofits", "What happens to the quote when a fixture count changes?", "It counts existing fixtures before pricing commercial lighting retrofits.", "We inventory existing fixtures before preparing a retrofit proposal."),
  lead("summerhillbuilders", "Summerhill Builders", "Columbus, OH", "Construction", "(555) 010-0186", "/preconstruction", "How do you turn a site walk into a scope that trades can price?", "Its preconstruction team walks the site before inviting subcontractor bids.", "We walk the site with the owner before sending scopes to trade partners."),
  lead("ridgelineelectrical", "Ridgeline Electrical", "Boise, ID", "Electrical", undefined, "/commercial", "How do you verify available capacity before quoting a service upgrade?", "It reviews existing service capacity for commercial upgrades.", "We review the existing service before recommending an upgrade."),
  lead("petrelsecurity", "Petrel Security", "San Diego, CA", "Security", "(555) 010-0191", "/access", "What do you need to see on site to quote an access upgrade?", "It surveys doors and wiring before pricing access upgrades.", "We survey doors and existing wiring before quoting an access upgrade.", { doubt: "The page doesn’t say whether it still serves commercial sites." }),
  lead("orchardsolar", "Orchard Solar", "Loveland, CO", "Solar", "(555) 010-0192", "/commercial", "How do you check whether a roof can support the system you quote?", "It reviews roof conditions before drafting a commercial solar proposal.", "A roof assessment is part of every commercial proposal.", { doubt: "The proposal process is described on an undated page." }),
  lead("lindenpipe", "Linden Pipe & Drain", "Albany, NY", "Water systems", "(555) 010-0121", "/inspection", "Who decides what to repair after a camera inspection?", "It records sewer inspections before recommending repairs.", "We provide inspection footage and a written recommendation.", { bucket: "Worked", outcome: "Follow-up agreed", step: 3 }),
  lead("fairwayair", "Fairway Air Systems", "Reno, NV", "HVAC", "(555) 010-0122", "/maintenance", "How do you flag equipment that’s due for replacement?", "It documents equipment condition during service visits.", "Our maintenance reports include the condition of each unit.", { bucket: "Worked", outcome: "No answer", step: 3 }),
  lead("brackenfire", "Bracken Fire & Safety", "Tulsa, OK", "Fire protection", "(555) 010-0123", "/inspections", "Who reviews the deficiencies before an estimate goes out?", "It lists deficiencies after each commercial inspection.", "Every inspection includes a written deficiency report.", { bucket: "Worked", outcome: "Reached the right person", step: 3 }),
  lead("fieldstonelighting", "Fieldstone Lighting", "Salem, OR", "Lighting", "(555) 010-0124", "/audits", "Who reviews the fixture count before the proposal goes out?", "It offers facility lighting audits.", "Our audits record fixture counts and operating hours.", { bucket: "Worked", outcome: "Not interested", step: 3 }),
  lead("copperline", "Copperline Electric", "Mesa, AZ", "Electrical", "(555) 010-0125", "/services", "Do you quote upgrades for small commercial buildings?", "The website lists electrical service upgrades.", "We replace residential panels and service equipment.", { bucket: "Ruled out", outcome: "Residential work only" }),
  lead("wrenbarrier", "Wren Barrier Systems", "Fresno, CA", "Security", "(555) 010-0126", "/products", "Do you install the access equipment you sell?", "It lists access equipment for commercial gates.", "Equipment ships directly to your installer.", { bucket: "Ruled out", outcome: "Supplies equipment; does not install it" }),
]
const prospects = [
  lead("willowfire", "Willow Fire Systems", "Richmond, VA", "Fire protection", "(555) 010-0114", "/inspections", "How do you go from a list of deficiencies to a repair estimate?", "It provides itemized repair estimates after sprinkler inspections.", "After inspection, we prepare an itemized estimate for any required repairs."),
  lead("marshwater", "Marsh Water Service", "Savannah, GA", "Water systems", "(555) 010-0115", "/testing", "Who prices the fix when equipment fails a test?", "It offers testing and repair for commercial backflow equipment.", "We test and repair backflow equipment for commercial properties."),
]

// A doubt stays on the record after the source is confirmed, but no longer holds up the call.
function openDoubt(company: Company) {
  return company.step < 2 ? company.doubt : undefined
}

const isSample = (company: Company) => company.site.endsWith(".example")

// The seller's own calendar date. It refreshes when a tab left open overnight is used again.
function localDate() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-")
}
function onReturn(callback: () => void) {
  window.addEventListener("focus", callback)
  document.addEventListener("visibilitychange", callback)
  return () => { window.removeEventListener("focus", callback); document.removeEventListener("visibilitychange", callback) }
}

function newEntryId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, "0")).join("")
}

function readiness(company: Company): Readiness {
  if (company.step === 3) return "Log result"
  return !company.phone || openDoubt(company) ? "Check first" : company.step >= 2 ? "Ready to call" : "Confirm source"
}

function Status({ state }: { state: Readiness }) {
  const color = state === "Ready to call" ? "text-moss" : state === "Check first" ? "text-persimmon" : state === "Log result" ? "text-ink" : "text-stone"
  const shape = state === "Ready to call" ? "size-2 rounded-full bg-current" : state === "Check first" ? "h-0.5 w-2 bg-current" : state === "Log result" ? "size-2 bg-current" : "size-2 rounded-full border border-current"
  return <span className={`inline-flex items-center gap-2 text-sm leading-6 font-medium ${color}`}><span aria-hidden="true" className={shape} />{state}</span>
}

const historyReturnLabel: Record<HistoryView, string> = {
  "All discoveries": "Back to discoveries", "Recent contacts": "Back to recent contacts", "Follow-ups": "Back to follow-ups",
}

// Changes once a save has reached the screen.
const progress = (c: Company) => [c.bucket, c.step, c.phone, c.followUpOn, c.contacts?.length].join("|")

const quiet = "inline-flex min-h-11 items-center text-sm text-stone hover:text-ink hover:underline underline-offset-4"
const primary = "inline-flex min-h-12 items-center justify-center rounded-[2px] bg-indigo px-6 text-base font-medium text-paper hover:underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"

const demoSeed = seed.map((company, index): Company => {
  const foundOn = index < 4 ? "2026-12-28" : index < 9 ? "2026-12-22" : "2026-12-11"
  if (company.bucket !== "Worked" || !company.outcome) return { ...company, foundOn }
  return { ...company, foundOn, contacts: [{ contactedOn: index === 9 ? "2026-12-14" : "2026-12-18", outcome: company.outcome,
    notes: index === 9 ? "Spoke with the service manager. Check back about how the repair estimate is handed off after the inspection." : undefined }],
    followUpOn: index === 9 ? "2026-12-28" : index === 10 ? "2027-01-04" : null,
  }
})

export default function App({ savedLeads, today: initialToday = "2026-12-28" }: { savedLeads?: Lead[]; today?: string }) {
  const demo = savedLeads === undefined
  const deviceDate = useSyncExternalStore(onReturn, localDate, () => initialToday)
  const today = demo ? initialToday : deviceDate // The demo's fixture dates are fixed.
  const [sampleCompanies, setCompanies] = useState(demoSeed)
  const companies = demo ? sampleCompanies : savedLeads.map(savedCompany)
  const [bucket, setBucket] = useState<Bucket>("Queue")
  const [selected, setSelected] = useState(demo ? "northgatefire" : "")
  const [query, setQuery] = useState("")
  const [trade, setTrade] = useState("")
  const [region, setRegion] = useState("")
  const [mobileDetail, setMobileDetail] = useState(true)
  const [finding, setFinding] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [outcome, setOutcome] = useState("")
  const [number, setNumber] = useState("")
  const [notice, setNotice] = useState("")
  const [history, setHistory] = useState(false)
  const [historyView, setHistoryView] = useState<HistoryView>("All discoveries")
  const [historyQuery, setHistoryQuery] = useState("")
  const [historyReturn, setHistoryReturn] = useState<HistoryPlace | "draft" | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  // The company being worked and the list order when it was opened, since each step can move it to another group.
  const [trail, setTrail] = useState<{ id: string; order: string[] } | null>(null)
  const [recordHistory, setRecordHistory] = useState(false)
  const [logging, setLogging] = useState(false)
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const searchRef = useRef<HTMLInputElement>(null)
  const detailRef = useRef<HTMLElement>(null)
  const sourceRef = useRef<HTMLParagraphElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const logHeadingRef = useRef<HTMLHeadingElement>(null)
  const logButtonRef = useRef<HTMLButtonElement>(null)
  const activeRef = useRef<HTMLButtonElement>(null)
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const returnRef = useRef<HTMLButtonElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const fieldRef = useRef<HTMLElement>(null)
  const saving = useRef<{ id: string; before: string } | null>(null)
  const afterRef = useRef<(() => void) | null>(null)
  const [, rerender] = useReducer((count: number) => count + 1, 0)
  const entryId = useRef("")

  const tradeOptions = [...new Set(companies.map(c => c.trade))].sort()
  const stateOptions = [...new Set(companies.flatMap(c => /, ([A-Z]{2})$/.exec(c.place)?.[1] ?? []))].sort()
  const visible = companies.filter(c => c.bucket === bucket && (!trade || c.trade === trade) &&
    (!region || c.place.endsWith(`, ${region}`)) &&
    `${c.name} ${c.place} ${c.trade} ${c.bucket === "Queue" ? readiness(c) : ""} ${c.why}`.toLowerCase().includes(query.trim().toLowerCase()))
  // Same order as the index: by readiness in the queue, with samples after real leads.
  const ordered = [...visible].sort((a, b) =>
    (bucket === "Queue" ? states.indexOf(readiness(a)) - states.indexOf(readiness(b)) : 0) || Number(isSample(a)) - Number(isSample(b)))
  // A company stays open after a save moves it out of this list, until the seller chooses to move on.
  const company = visible.find(c => c.id === selected) ?? (trail && trail.id === selected ? companies.find(c => c.id === selected) : undefined) ??
    ordered.find(c => !isSample(c)) ?? ordered[0]
  const order = trail && trail.id === company?.id && trail.order.includes(trail.id) ? trail.order : ordered.map(c => c.id)
  const others = ordered.filter(c => c.id !== company?.id && (!isSample(c) || (company && isSample(company))))
  const nextUp = bucket === "Queue" && company && !historyReturn ?
    order.slice(order.indexOf(company.id) + 1).flatMap(id => others.find(c => c.id === id) ?? [])[0] ?? others[0] : undefined
  const place = company && ordered.includes(company) ? company.id : nextUp?.id
  const toLog = bucket === "Queue" ? ordered.filter(c => c.step === 3) : []
  const due = dueCount(companies, today)
  const prospect = prospects.find(p => !companies.some(c => c.id === p.id))

  // Focus and scroll changes wait for the screen they apply to, and a later action replaces an earlier one.
  function afterRender(run: () => void) {
    afterRef.current = run
    rerender()
  }
  useEffect(() => {
    const run = afterRef.current
    afterRef.current = null
    run?.()
  })

  // The control that was used may be gone or disabled once a save lands, so move focus to the next thing to do.
  useEffect(() => {
    const saved = saving.current
    if (!saved || !company || saved.id !== company.id || progress(company) === saved.before) return
    saving.current = null
    const focused = document.activeElement
    if (focused && focused !== document.body && !focused.matches(":disabled")) return
    if (company.bucket === "Queue") {
      (logHeadingRef.current ?? fieldRef.current ?? primaryRef.current)?.focus()
      return
    }
    revealDetail()
    ;(nextRef.current ?? returnRef.current ?? logButtonRef.current ?? detailRef.current)?.focus({ preventScroll: true })
  })

  // Call before a change to a company, so the page can keep its place.
  function begin(c: Company) {
    setSelected(c.id)
    if (trail?.id !== c.id) setTrail({ id: c.id, order: ordered.map(item => item.id) })
    saving.current = { id: c.id, before: progress(c) }
  }

  function fail(error: string) {
    saving.current = null
    setNotice(error)
    afterRender(() => {
      noticeRef.current?.scrollIntoView({ block: "nearest" })
      if (document.activeElement === document.body || document.activeElement?.matches(":disabled")) noticeRef.current?.focus({ preventScroll: true })
    })
  }

  // From a button or the keyboard, focus follows the seller into the company even if it is already in view.
  function moveTo(id: string) {
    select(id)
    afterRender(() => { revealDetail(); detailRef.current?.focus({ preventScroll: true }) })
  }

  function select(id: string) {
    setSelected(id)
    setTrail({ id, order: ordered.map(c => c.id) })
    setHistoryReturn(null)
    setFinding(false)
    setMobileDetail(true)
    setPreview(null)
    setOutcome("")
    setNumber("")
    setNotice("")
    setLogging(false)
    entryId.current = ""
    afterRender(revealDetail)
  }

  // Only for a deliberate selection. If the company is already on screen, the page and focus stay put.
  function revealDetail() {
    if (window.matchMedia("(max-width: 767px)").matches) {
      detailRef.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
      return
    }
    const heading = headingRef.current?.getBoundingClientRect()
    const top = detailRef.current?.getBoundingClientRect().top ?? 0
    if (!heading || (top >= 0 && heading.bottom <= window.innerHeight)) return
    detailRef.current?.focus({ preventScroll: true })
    detailRef.current?.scrollIntoView({ block: "start" })
  }

  function update(id: string, changes: Partial<Company>) {
    setCompanies(previous => previous.map(c => c.id === id ? { ...c, ...changes } : c))
  }

  function persist(c: Company, intent: string, noticeAfter?: string, form?: FormData) {
    if (c.recordId == null) return
    const id = c.recordId
    setNotice("")
    begin(c)
    startTransition(async () => {
      try {
        const result = await updateLead(id, intent, form)
        if (!result.ok) { fail(result.error); return }
        if (intent === "contact") { setLogging(false); entryId.current = "" }
        if (intent === "phone") setNumber("")
        if (noticeAfter) setNotice(noticeAfter)
        router.refresh()
      } catch { fail("Couldn’t save this change. Please try again.") }
    })
  }

  function openHistory(record = false, view: HistoryView = "All discoveries") {
    setHistoryView(view)
    setHistoryQuery("")
    setHistoryReturn(null)
    setFinding(false)
    setRecordHistory(record)
    setHistory(true)
    afterRender(() => { document.getElementById("history-title")?.focus(); window.scrollTo(0, 0) })
  }

  function goHome() {
    setHistory(false)
    setRecordHistory(false)
    resetFilters()
    setBucket("Queue")
    select(demo ? "northgatefire" : "")
    afterRender(() => {
      detailRef.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }

  function returnToHistory(place: HistoryPlace | "draft") {
    if (place === "draft") { openHistory(true); return }
    setHistoryView(place.view)
    setHistoryQuery(place.query)
    setRecordHistory(false)
    setHistory(true)
  }

  function openFromHistory(id: string, place?: HistoryPlace | "draft") {
    const existing = companies.find(c => c.id === id)
    if (!existing) { router.refresh(); return }
    resetFilters()
    setBucket(existing.bucket)
    setHistory(false)
    select(id)
    setHistoryReturn(place ?? null)
    afterRender(() => { detailRef.current?.focus({ preventScroll: true }); window.scrollTo(0, 0) })
  }

  function openSource(c: Company, focusPreview = false) {
    if (c.website) {
      if (isSample(c)) {
        setPreview(c.id)
        if (focusPreview) afterRender(() => sourceRef.current?.focus())
      } else window.open(c.website, "_blank", "noopener,noreferrer")
      if (c.bucket === "Queue" && c.step === 0) persist(c, "open")
      return
    }
    setPreview(c.id)
    if (c.bucket === "Queue" && c.step === 0) update(c.id, { step: 1 })
    if (focusPreview) afterRender(() => sourceRef.current?.focus())
  }

  function advance(c: Company) {
    if (demo) begin(c)
    if (!demo) {
      if (c.step === 0) openSource(c)
      if (c.step === 1) persist(c, "confirm")
      if (c.step === 2 && c.phone) {
        if (!isSample(c)) window.location.href = `tel:${c.phone.replace(/[^\d+]/g, "")}`
        persist(c, "call", isSample(c) ? "Sample company. No call was placed." : undefined)
      }
      if (c.step === 2 && !c.phone) {
        const form = new FormData()
        form.set("phone", number)
        persist(c, "phone", undefined, form)
      }
      return
    }
    if (c.step === 0) openSource(c, true)
    else if (c.step === 1) {
      setPreview(null)
      update(c.id, { step: 2 })
    } else if (c.step === 2 && !c.phone) {
      const digits = number.replace(/\D/g, "")
      if (digits.length !== 10) return
      update(c.id, { phone: `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` })
      setNumber("")
    } else if (c.step === 2) update(c.id, { step: 3 })
    else if (outcome) {
      update(c.id, { bucket: "Worked", outcome, contacts: [...(c.contacts ?? []), { contactedOn: today, outcome }] })
      setOutcome("")
      setNotice(`${c.name}: result saved in Worked.`)
    }
  }

  function resetFilters() { setQuery(""); setTrade(""); setRegion("") }

  const action = company && (company.step === 0 ? "Open the source" : company.step === 1 ? "Confirm the source" :
    company.step === 2 ? (company.phone ? `Call ${company.phone}` : "Save phone number") : "Save result")

  // Sits beside History, or on the date row where a phone has no room for it.
  function dueLink(placement: string) {
    return due > 0 && <button type="button" onClick={() => openHistory(false, "Follow-ups")}
      className={`${placement} min-h-11 items-center text-sm text-persimmon underline-offset-4 hover:underline`}>{due} follow-up{due === 1 ? "" : "s"} due</button>
  }

  function entry(c: Company) {
    const active = !finding && c.id === company?.id
    return <li key={c.id}>
      <button id={`lead-${c.id}`} ref={c.id === place ? activeRef : undefined} type="button" aria-current={active ? "true" : undefined} onClick={event => event.detail === 0 ? moveTo(c.id) : select(c.id)} className="group relative flex min-h-12 w-full flex-col justify-center text-left leading-6">
        {active && <span aria-hidden="true" className="absolute top-3 -left-4 h-4 w-0.5 bg-indigo" />}
        <span className={`text-base font-medium group-hover:text-ink ${active ? "text-ink" : "text-stone"}`}>{c.name}</span>
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm leading-5 text-stone">
          <span>{c.place} · {c.trade}{!demo && isSample(c) ? " · Sample" : ""}</span>
          {c.bucket === "Queue" && (!c.phone || openDoubt(c)) && <span className="text-persimmon">· {!c.phone ? "No phone" : "1 doubt"}</span>}
        </span>
      </button>
    </li>
  }

  function evidence(company: Company) {
    return <>
      {company.why && <section className="mt-8" aria-label="Reason to call">
        <h2 className="text-sm leading-6 font-medium text-stone">Why</h2>
        <p className="mt-1 max-w-[456px] text-base leading-6">{company.why}</p>
      </section>}

      {company.quote && <figure className="mt-6">
        <figcaption className="text-sm leading-6 font-medium text-stone">The page says</figcaption>
        <blockquote className="mt-1 max-w-[456px] text-base leading-6">&ldquo;{company.quote}&rdquo;</blockquote>
        <p className="mt-2 break-words text-sm leading-6 text-stone">Source: {company.site}{company.path}, {company.date}</p>
        {preview === company.id && <p ref={sourceRef} tabIndex={-1} className="mt-2 text-sm leading-6 text-stone">Sample source preview: the excerpt above is fictional.</p>}
      </figure>}
    </>
  }

  function contactHistory(company: Company) {
    return !!company.contacts?.length && <section className="mt-8" aria-label="Contact history">
        <h2 className="text-xl font-medium">Contact history</h2>
        {company.followUpOn && <p className="mt-2 text-sm text-persimmon">Follow-up {dateLabel(company.followUpOn)}{!demo && <button type="button" disabled={pending} onClick={() => persist(company, "clear-follow-up", "Follow-up cleared.")} className={`${quiet} ml-3`}>Clear follow-up</button>}</p>}
        <ul className="mt-3 space-y-3">{[...company.contacts].reverse().sort((a, b) => b.contactedOn.localeCompare(a.contactedOn)).map((contact, index) =>
          <li key={`${contact.contactedOn}-${index}`} className="text-sm leading-6">
            <time className="text-stone" dateTime={contact.contactedOn}>{dateLabel(contact.contactedOn)}</time> · {contact.outcome}
            {contact.notes && <p className="mt-1 whitespace-pre-wrap">{contact.notes}</p>}
          </li>
        )}</ul>
      </section>
  }

  return (
    <div className="mx-auto min-h-screen max-w-[1600px] px-6 sm:px-10 xl:px-[88px]">
      <header className="grid min-h-24 grid-cols-[1fr_auto] items-center gap-x-4 border-b border-hairline py-4 md:grid-cols-[1fr_auto_1fr] xl:grid-cols-[392px_1fr_auto]">
        <button type="button" onClick={goHome} aria-label="Signalframe home" className="min-h-11 justify-self-start text-xl font-semibold tracking-[-0.025em] underline-offset-4 hover:underline">Signalframe</button>
        <button type="button" onClick={goHome} aria-label={`${dateLabel(today, true)} — return to home`} className={`${quiet} col-span-2 col-start-1 row-start-2 justify-self-start md:col-span-1 md:col-start-2 md:row-start-1`}>
          <time dateTime={today}>{dateLabel(today, true)}</time>
        </button>
        {dueLink("col-span-2 col-start-1 row-start-2 inline-flex justify-self-end md:hidden")}
        <div className="col-start-2 row-start-1 flex flex-wrap justify-end gap-x-4 justify-self-end md:col-start-3 md:gap-x-6">
        <button type="button" aria-pressed={history} className={`${quiet} ${history ? "font-semibold text-ink" : ""}`} onClick={() => openHistory()}>History</button>
        {dueLink("hidden md:inline-flex")}
        <button type="button" className={quiet} onClick={() => {
          if (!demo) { openHistory(true); return }
          setHistory(false)
          setHistoryReturn(null); setFinding(!finding); setMobileDetail(true); setNotice(""); setPreview(null)
          afterRender(() => detailRef.current?.focus())
        }}>{demo ? (finding && !history ? "Back to the queue" : "Find more companies") : "Record a company"}</button>
        </div>
      </header>

      {history ? <DiscoveryHistory view={historyView} onView={setHistoryView} query={historyQuery} onQuery={setHistoryQuery} returnTo={historyReturn === "draft" ? null : historyReturn} draft={draft} onDraft={setDraft} entry={recordHistory && !demo} onEntry={setRecordHistory} companies={companies} today={today} demo={demo} onOpen={openFromHistory} onBack={() => {
        setHistory(false); setHistoryReturn(null); setMobileDetail(true); afterRender(() => detailRef.current?.focus())
      }} /> : <main className="grid gap-y-8 pb-16 pt-6 md:grid-cols-[256px_minmax(0,496px)] md:gap-x-12 md:pt-12 lg:gap-x-20 xl:grid-cols-[296px_minmax(0,496px)] xl:gap-x-24">
        <aside aria-label="Company index" className={`${mobileDetail ? "hidden md:block" : ""} min-w-0`}>
          <nav aria-label="Company views" className="flex flex-wrap items-center justify-between gap-x-2">
            {buckets.map(item => <button type="button" key={item} aria-pressed={bucket === item} onClick={() => {
              setBucket(item); setSelected(""); setHistoryReturn(null); setFinding(false); setPreview(null); setOutcome(""); setNumber(""); setNotice(""); setLogging(false)
            }} className={`min-h-11 whitespace-nowrap text-lg hover:text-ink md:text-base xl:text-lg ${bucket === item ? "font-semibold text-ink" : "font-medium text-stone"}`}>
              {item} <span className="ml-0.5 tabular-nums">{companies.filter(c => c.bucket === item).length}</span>
            </button>)}
          </nav>
          <div role="search" aria-label="Filter companies" className="mt-2 flex min-w-0 items-center gap-2 border-b border-stone">
            <input ref={searchRef} type="search" aria-label="Search companies" placeholder="Search" value={query} onChange={e => { setQuery(e.target.value); setTrail(null); setHistoryReturn(null); setFinding(false); setPreview(null); setOutcome(""); setNumber("") }} className="min-h-11 min-w-0 flex-1 text-sm placeholder:text-stone" />
            <select aria-label="Filter by trade" value={trade} onChange={e => { setTrade(e.target.value); setTrail(null); setHistoryReturn(null); setFinding(false); setPreview(null); setOutcome(""); setNumber("") }} className="min-h-11 w-28 cursor-pointer bg-paper text-sm text-stone hover:text-ink">
              <option value="">All trades</option>{tradeOptions.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <select aria-label="Filter by state" value={region} onChange={e => { setRegion(e.target.value); setTrail(null); setHistoryReturn(null); setFinding(false); setPreview(null); setOutcome(""); setNumber("") }} className="min-h-11 w-[80px] cursor-pointer bg-paper text-sm text-stone hover:text-ink">
              <option value="">All states</option>{stateOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {toLog.length > 0 && <button type="button" className={`${quiet} mt-2 -mb-4`} onClick={() => {
            const row = document.getElementById(`lead-${toLog[0].id}`)
            row?.scrollIntoView({ block: "center" })
            row?.focus({ preventScroll: true })
          }}>{toLog.length} result{toLog.length === 1 ? "" : "s"} to log</button>}
          {!visible.length ? <div className="mt-8 text-sm text-stone"><p>No companies match this view.</p>{(query || trade || region) && <button className={quiet} onClick={resetFilters}>Clear filters</button>}</div> :
            bucket === "Queue" ? <div className="mt-6 space-y-4">{states.map(state => {
              const group = ordered.filter(c => readiness(c) === state)
              return group.length > 0 && <section key={state} aria-label={state}>
                <h2 className="mb-1"><Status state={state} /></h2>
                <ul className="space-y-1">{group.map(entry)}</ul>
              </section>
            })}</div> : <ul className="mt-6 space-y-1">{ordered.map(entry)}</ul>}
        </aside>

        <section ref={detailRef} tabIndex={-1} aria-label="Company detail" className={`${mobileDetail ? "" : "hidden md:block"} min-w-0 scroll-mt-12 focus:outline-none`}>
          {historyReturn ? <button ref={returnRef} type="button" className={`${quiet} mb-4`} onClick={() => returnToHistory(historyReturn)}>{historyReturn === "draft" ? "Back to draft" : historyReturnLabel[historyReturn.view]}</button> :
          <button type="button" className={`${quiet} mb-4 md:hidden`} onClick={() => { setMobileDetail(false); afterRender(() => {
            activeRef.current?.scrollIntoView({ block: "center" });
            (activeRef.current ?? searchRef.current)?.focus({ preventScroll: true })
          }) }}>Back to company index</button>}
          <p ref={noticeRef} tabIndex={-1} role="status" className={notice ? "mb-4 text-sm text-stone" : "sr-only"}>{notice}</p>
          {finding ? <div className="motion-safe:animate-detail pt-2">
            <p className="text-sm text-stone">Sample research</p>
            <h1 className="mt-4 text-[32px] leading-[1.375] font-normal tracking-[-0.025em]">Find more companies</h1>
            {prospect ? <>
              <h2 className="mt-8 text-xl font-medium tracking-[-0.015em]">{prospect.name}</h2>
              <p className="mt-2 text-sm text-stone">{prospect.place} · {prospect.trade}</p>
              <p className="mt-4 text-base leading-6">{prospect.why}</p>
              <button type="button" className={`${primary} mt-8`} onClick={() => {
                setCompanies(current => [...current, prospect]); resetFilters(); setBucket("Queue"); select(prospect.id)
              }}>Add to queue</button>
              <p className="mt-4 text-sm text-stone">Fictional sample results. No live search is connected.</p>
            </> : <p className="mt-4 text-base">All sample companies are in your queue.</p>}
          </div> : company ? <article key={company.id} className="motion-safe:animate-detail pt-2">
            {company.bucket === "Queue" ? <Status state={readiness(company)} /> : <p className="text-sm leading-6 text-stone">{company.bucket} · {company.outcome}</p>}
            <h1 ref={headingRef} className="mt-3 text-xl leading-8 font-medium tracking-[-0.015em]">{company.name}</h1>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm leading-6 text-stone">
              <span>{company.place} · {company.trade}</span>
              {company.phone && (!isSample(company) && (company.bucket === "Worked" || company.step === 3) ?
                <a href={`tel:${company.phone.replace(/[^\d+]/g, "")}`} className="relative underline underline-offset-4 before:absolute before:-inset-y-2.5 before:inset-x-0 hover:text-ink">{company.phone}</a> :
                <span>{company.phone}</span>)}
              <button type="button" onClick={() => openSource(company, true)} className="relative min-h-6 break-all underline underline-offset-4 before:absolute before:-inset-y-2.5 before:inset-x-0 hover:text-ink">{company.site}</button>
            </div>
            {!demo && <p className="mt-2 text-sm text-stone">First found <time dateTime={company.foundOn}>{dateLabel(company.foundOn)}</time></p>}
            {company.bucket === "Queue" && (openDoubt(company) || !company.phone) && <p className="mt-4 text-sm leading-6 text-persimmon">{[!company.phone && "No phone number on file.", openDoubt(company)].filter(Boolean).join(" ")}</p>}
            {company.bucket === "Queue" && company.step >= 2 && company.doubt && <p className="mt-4 text-sm leading-6 text-stone">Still to check: {company.doubt}</p>}

            <section className="mt-10" aria-label="Call question">
              <p className="text-sm leading-6 text-stone">Ask</p>
              <h2 className="mt-2 max-w-[496px] text-[32px] leading-[1.375] font-normal tracking-[-0.025em] text-pretty">{company.ask || "What should we know about how you handle this work?"}</h2>
            </section>

            {!demo && (company.bucket === "Worked" ? logging : company.bucket === "Queue" && company.step === 3) ? <form key={company.id} className="mt-8 grid gap-4" onSubmit={event => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              entryId.current ||= newEntryId()
              form.set("entryId", entryId.current)
              persist(company, "contact", `${company.name}: contact recorded.`, form)
            }}>
              <h2 ref={logHeadingRef} tabIndex={-1} className="text-xl font-medium">Log a contact</h2>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <label className="text-sm text-stone">Contact date<input className={inputStyle} type="date" name="contactedOn" defaultValue={today} required /></label>
                <label className="text-sm text-stone">Follow-up date (optional)<input className={inputStyle} type="date" name="followUpOn" defaultValue={company.followUpOn && company.followUpOn > today ? company.followUpOn : undefined} /></label>
              </div>
              <label className="text-sm text-stone">Outcome<select className={inputStyle} name="outcome" required defaultValue="">
                <option value="">Choose an outcome</option>{outcomes.map(result => <option key={result}>{result}</option>)}
              </select></label>
              <label className="text-sm text-stone">Conversation notes (optional)<textarea className={inputStyle} name="notes" maxLength={1200} rows={3} /></label>
              <div className="flex flex-wrap items-center gap-4"><button disabled={pending} className={saveStyle} type="submit">{pending ? "Saving…" : "Save contact"}</button>
                {company.bucket === "Worked" && <button className={quiet} type="button" onClick={() => { setLogging(false); entryId.current = ""; afterRender(() => logButtonRef.current?.focus()) }}>Cancel</button>}
              </div>
            </form> : company.bucket === "Queue" ? <div className="mt-10">
              <p role="group" aria-label="Call progress" className="text-sm leading-6 text-stone">{steps.map((step, index) =>
                <span key={step}><span aria-current={index === company.step ? "step" : undefined} className={index === company.step ? "font-medium text-ink" : undefined}>{step}</span>{index === steps.length - 1 ? "." : ", "}</span>
              )}</p>
              {company.step === 2 && !company.phone && <label className="mt-4 flex max-w-64 flex-col text-sm leading-6 text-stone">
                Phone number <input ref={el => { fieldRef.current = el }} type="tel" value={number} onChange={e => setNumber(e.target.value)} placeholder="Enter 10 digits" className="min-h-11 border-b border-stone text-base text-ink placeholder:text-stone" />
              </label>}
              {company.step === 3 && <label className="mt-4 flex max-w-64 flex-col text-sm leading-6 text-stone">
                Call outcome · no call placed in this demo
                <select ref={el => { fieldRef.current = el }} value={outcome} onChange={e => setOutcome(e.target.value)} className="min-h-11 border-b border-stone bg-paper text-base text-ink">
                  <option value="">Choose an outcome</option>{outcomes.map(result => <option key={result}>{result}</option>)}
                </select>
              </label>}
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
                <button ref={primaryRef} type="button" className={primary} disabled={pending || (company.step === 3 && !outcome) || (company.step === 2 && !company.phone && number.replace(/\D/g, "").length !== 10)} onClick={() => advance(company)}>{action}</button>
                <button type="button" className={`${quiet} underline decoration-hairline`} disabled={pending} onClick={() => {
                  if (!demo) { persist(company, "archive", `${company.name} moved to Ruled out.`); return }
                  begin(company)
                  update(company.id, { bucket: "Ruled out", outcome: "Not a fit" }); setNotice(`${company.name} moved to Ruled out.`)
                }}>Not a fit</button>
                {nextUp && <button type="button" className={quiet} onClick={() => moveTo(nextUp.id)}>Next in queue</button>}
              </div>
            </div> : <div className="mt-8 flex flex-wrap items-center gap-4">
              {nextUp && <><button ref={nextRef} type="button" className={primary} aria-describedby="next-company" onClick={() => moveTo(nextUp.id)}>Next in queue</button>
                <p id="next-company" className="min-w-0 text-sm text-stone">{nextUp.name}</p><span className="w-full" /></>}
              {!demo && company.bucket === "Worked" && <button ref={logButtonRef} className={nextUp ? `${quiet} underline` : saveStyle} type="button" onClick={() => { setLogging(true); afterRender(() => logHeadingRef.current?.focus()) }}>Log another contact</button>}
              <button type="button" className={`${quiet} underline`} disabled={pending} onClick={() => {
              if (!demo) { persist(company, "return", `${company.name} returned to the queue.`); return }
              begin(company)
              update(company.id, { bucket: "Queue", outcome: undefined, step: company.step === 3 ? 2 : company.step })
              setNotice(`${company.name} returned to the queue.`)
            }}>Return to queue</button></div>}

            {/* On a follow-up, what was said last matters more than why the company was first worth a call. */}
            {company.bucket === "Worked" ? <>{contactHistory(company)}{evidence(company)}</> : <>{evidence(company)}{contactHistory(company)}</>}
          </article> : <p className="pt-2 text-base text-stone">No company to show. Choose another view or change your filters.</p>}
        </section>
      </main>}
    </div>
  )
}
