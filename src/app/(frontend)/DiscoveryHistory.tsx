'use client'

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { addLead } from "./lead-actions"

export type Contact = { contactedOn: string; outcome: string; notes?: string | null }
export type HistoryCompany = { id: string; name: string; place: string; trade: string; bucket: string; foundOn: string; contacts?: Contact[]; followUpOn?: string | null; site: string }

const historyViews = ["All discoveries", "Recent contacts", "Follow-ups"] as const
export type HistoryView = (typeof historyViews)[number]
/** Where a company was opened from, so the seller can carry on from the same row. */
export type HistoryPlace = { view: HistoryView; query: string; id: string; day: string; order: string[]; scrollY: number }

/** An unsaved company, kept in memory while the seller checks a duplicate. */
export type Draft = { values: Record<string, string>; prep: boolean }

export const dateLabel = (day: string, weekday = false) => new Intl.DateTimeFormat("en-US", {
  ...(weekday ? { weekday: "long" as const } : { year: "numeric" as const }),
  month: "long", day: "numeric", timeZone: "UTC",
}).format(new Date(`${day}T12:00:00Z`))

export const inputStyle = "min-h-11 w-full min-w-0 border-b border-stone bg-paper py-2 text-base text-ink"
const linkStyle = "inline-flex min-h-11 items-center text-sm text-stone underline underline-offset-4 hover:text-ink"
export const saveStyle = "min-h-12 rounded-[2px] bg-indigo px-6 text-base font-medium text-paper hover:underline disabled:cursor-not-allowed disabled:opacity-60"

export function latestContact(contacts: Contact[] = []) {
  return contacts.reduce<Contact | undefined>((latest, contact) => !latest || contact.contactedOn >= latest.contactedOn ? contact : latest, undefined)
}

export function dueCount(companies: HistoryCompany[], today: string) {
  return companies.filter(c => c.bucket !== "Ruled out" && c.followUpOn && c.followUpOn <= today).length
}

export function DiscoveryHistory({ companies, today, demo, view, onView, query, onQuery, returnTo, draft, onDraft, entry, onEntry, onOpen, onBack }: {
  companies: HistoryCompany[]; today: string; demo: boolean; view: HistoryView; onView: (view: HistoryView) => void; query: string; onQuery: (query: string) => void; returnTo: HistoryPlace | null; draft: Draft | null; onDraft: (draft: Draft | null) => void; entry: boolean; onEntry: (entry: boolean) => void; onOpen: (id: string, place?: HistoryPlace | "draft") => void; onBack: () => void
}) {
  const [message, setFeedback] = useState<{ text: string; existing?: string; saved?: boolean }>({ text: "" })
  // Errors belong to the form and the success note to the list, so neither lingers in the other.
  const feedback: typeof message = !!message.saved === entry ? { text: "" } : message
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const since = new Date(`${today}T12:00:00Z`)
  since.setUTCDate(since.getUTCDate() - 14)
  const cutoff = since.toISOString().slice(0, 10)
  const due = dueCount(companies, today)
  const matched = companies.filter(c => (
    (view === "All discoveries" || (view === "Follow-ups" ? !!c.followUpOn && c.bucket !== "Ruled out" :
      (latestContact(c.contacts)?.contactedOn ?? "") >= cutoff)) &&
    `${c.name} ${c.place} ${c.trade} ${c.site} ${c.contacts?.map(contact => `${contact.notes ?? ""} ${contact.outcome}`).join(" ") ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())
  ))
  const groups = new Map<string, HistoryCompany[]>()
  for (const company of matched) {
    const day = view === "Follow-ups" ? (company.followUpOn ?? today) :
      view === "Recent contacts" ? (latestContact(company.contacts)?.contactedOn ?? today) : company.foundOn
    const group = groups.get(day)
    if (group) group.push(company)
    else groups.set(day, [company])
  }
  const dayOf = (id: string) => [...groups].find(([, group]) => group.some(c => c.id === id))?.[0]
  const dates = [...groups.keys()].sort((a, b) => view === "Follow-ups" ? a.localeCompare(b) : b.localeCompare(a))
  const order = dates.flatMap(day => groups.get(day)?.map(c => c.id) ?? [])
  const errorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!returnTo) return
    // A company that was cleared or moved to another date is done here, so land on the next one still in its place.
    const at = returnTo.order.indexOf(returnTo.id)
    const target = dayOf(returnTo.id) === returnTo.day ? returnTo.id :
      [...returnTo.order.slice(at + 1), ...returnTo.order.slice(0, at).reverse()].find(id => order.includes(id))
    const row = target && document.getElementById(`history-${target}`)
    window.scrollTo(0, returnTo.scrollY)
    if (row) { row.focus({ preventScroll: true }); row.scrollIntoView({ block: "nearest" }) }
    else { document.getElementById("history-title")?.focus({ preventScroll: true }); window.scrollTo(0, 0) }
    // Runs once, when the list is reopened from a company.
  }, [])

  useEffect(() => {
    if (message.text && !message.saved) errorRef.current?.scrollIntoView({ block: "nearest" })
  }, [message])

  function showForm(open: boolean) {
    if (!open) onDraft(null)
    onEntry(open)
    setFeedback({ text: "" })
    requestAnimationFrame(() => { document.getElementById("history-title")?.focus({ preventScroll: true }); window.scrollTo(0, 0) })
  }

  return <main className="grid gap-x-16 gap-y-8 pb-16 pt-8 md:grid-cols-[224px_minmax(0,560px)] md:pt-12 xl:grid-cols-[296px_minmax(0,560px)] xl:gap-x-24">
    <aside aria-label="History filters" className="min-w-0">
      {entry ? <button type="button" onClick={() => showForm(false)} className={linkStyle}>Back to history</button> : <>
      <button type="button" onClick={onBack} className={linkStyle}>Back to company queue</button>
      <div className="mt-4 flex flex-wrap gap-x-6 md:flex-col md:items-start">
        {historyViews.map(item => <button key={item} type="button"
          aria-pressed={view === item} onClick={() => { onView(item); setFeedback({ text: "" }) }}
          className={`min-h-11 text-left text-base hover:text-ink ${view === item ? "font-semibold text-ink" : "text-stone"}`}>
          {item}{item === "Follow-ups" && due > 0 && <span className="ml-2 text-sm text-persimmon">{due} due</span>}
        </button>)}
      </div>
      <label className="mt-4 block text-sm text-stone">Search history
        <input type="search" className={`${inputStyle} placeholder:text-stone`} placeholder="Company, trade or notes" value={query} onChange={e => onQuery(e.target.value)} />
      </label>
      </>}
    </aside>
    <section aria-labelledby="history-title" className="min-w-0 motion-safe:animate-detail">
      <h1 id="history-title" tabIndex={-1} className="text-[32px] leading-[1.375] tracking-[-0.025em]">{entry ? "Record a company" : "Discovery history"}</h1>
      {demo ? <p className="mt-3 text-sm leading-6 text-stone">Sample history only. <a className={linkStyle} href="/admin">Sign in as a workspace editor</a> to record real leads.</p> :
        !entry && <button type="button" className={`${linkStyle} mt-2`} onClick={() => showForm(true)}>Record a company</button>}
      {entry ? <form className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-2" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        setFeedback({ text: "" })
        startTransition(async () => {
          try {
            const result = await addLead(form)
            if (result.ok) {
              onDraft(null); onEntry(false); onView("All discoveries"); onQuery(""); setFeedback({ text: "Company recorded and added to the queue.", saved: true }); router.refresh()
            } else setFeedback({ text: result.error, existing: result.existing == null ? undefined : String(result.existing) })
          } catch { setFeedback({ text: "Couldn’t save this company. Please try again." }) }
        })
      }}>
        {[
          ["name", "Company name", "text", 120], ["place", "City and state", "text", 100],
          ["trade", "Trade", "text", 80], ["foundOn", "Date found", "date", 10],
          ["website", "Company website or source link", "text", 500], ["phone", "Phone (optional)", "tel", 40],
        ].map(([name, label, type, max], index) => <label key={name} className="block min-w-0 text-sm leading-6 text-stone">{label}
          <input className={`${inputStyle} placeholder:text-stone`} placeholder={name === "place" ? "Example: Tampa, FL" : undefined} name={String(name)} type={String(type)} maxLength={Number(max)} required={index < 5} defaultValue={draft?.values[String(name)] ?? (name === "foundOn" ? today : undefined)} />
        </label>)}
        {/* Closed fields keep their text and are still submitted. */}
        <details open={draft?.prep} className="min-w-0 sm:col-span-2">
          <summary className="min-h-11 w-fit cursor-pointer py-2.5 text-sm leading-6 text-stone hover:text-ink">Add call prep (optional)</summary>
          <div className="grid gap-y-4 pt-2 pb-4">
            <label className="block min-w-0 text-sm leading-6 text-stone">What to ask<input className={inputStyle} name="ask" type="text" defaultValue={draft?.values.ask} maxLength={320} /></label>
            <label className="block min-w-0 text-sm leading-6 text-stone">Why it’s worth a call<input className={inputStyle} name="why" type="text" defaultValue={draft?.values.why} maxLength={1000} /></label>
          </div>
        </details>
        <p ref={errorRef} role="status" className={feedback.text ? "text-sm leading-6 text-stone sm:col-span-2" : "sr-only"}>{feedback.text}
          {feedback.existing && <button type="button" className={`${linkStyle} ml-2`} onClick={event => {
            const form = event.currentTarget.form!
            onDraft({ values: Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)])), prep: !!form.querySelector("details")?.open })
            onOpen(feedback.existing!, "draft")
          }}>Open existing company</button>}
        </p>
        <button type="submit" className={`${saveStyle} justify-self-start`} disabled={pending}>{pending ? "Saving…" : "Save company"}</button>
      </form> : <>
        <p className="mt-4 text-base leading-7 text-stone">{view === "Follow-ups" ? "Scheduled follow-ups, earliest first." : view === "Recent contacts" ? "Conversations from the past 14 days." : "Companies grouped by the date you first found them."}</p>
        <p role="status" className={feedback.text ? "mt-4 text-sm text-stone" : "sr-only"}>{feedback.text}</p>
        {dates.length === 0 && <p className="mt-8 text-base text-stone">{query ? "No companies match your search." : "Nothing to show here yet."}</p>}
        {dates.map(date => <section key={date} className="mt-8">
          <h2 className={`text-sm font-medium ${view === "Follow-ups" && date <= today ? "text-persimmon" : "text-stone"}`}>
            <time dateTime={date}>{dateLabel(date)}</time>{view === "Follow-ups" && date <= today ? (date === today ? " · Due today" : " · Overdue") : ""}
          </h2>
          <ul className="mt-2 space-y-2">{groups.get(date)?.map(c => {
            const last = latestContact(c.contacts)
            return <li key={c.id}><button id={`history-${c.id}`} type="button" onClick={() => onOpen(c.id, { view, query, id: c.id, day: date, order, scrollY: window.scrollY })} className="group flex min-h-14 w-full flex-col justify-center text-left">
              <span className="text-base font-medium group-hover:underline underline-offset-4">{c.name}</span>
              <span className="text-sm leading-6 text-stone">{c.place} · {c.trade} · {c.bucket}{c.site.endsWith(".example") ? " · Sample" : ""}</span>
              <span className="text-sm leading-6 text-stone">{last ? `Last contact: ${dateLabel(last.contactedOn)} · ${last.outcome}` : "No contact logged"}
                {c.followUpOn && view !== "Follow-ups" && <span className="text-ink"> · Follow-up {dateLabel(c.followUpOn)}</span>}</span>
            </button></li>
          })}</ul>
        </section>)}
      </>}
    </section>
  </main>
}
