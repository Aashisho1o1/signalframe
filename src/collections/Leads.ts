import type { Access, CollectionConfig } from "payload"
import { calendarDate, companyIdentity, companyWebsite, leadOutcomes } from "../lib/lead-fields"

const staffOnly: Access = ({ req }) => req.user?.collection === "admins"
const generated = { create: () => false, update: () => false }

export const Leads: CollectionConfig = {
  slug: "leads",
  admin: { useAsTitle: "name", defaultColumns: ["name", "foundOn", "followUpOn", "status"] },
  access: { read: staffOnly, create: staffOnly, update: staffOnly, delete: () => false },
  hooks: {
    beforeChange: [({ data, originalDoc }) => {
      const website = companyWebsite(data.website ?? originalDoc?.website ?? "")
      if (!website) throw new Error("A valid company website is required.")
      data.website = website.url
      data.domain = website.domain
      data.nameKey = companyIdentity(data.name ?? originalDoc?.name ?? "", data.place ?? originalDoc?.place ?? "")
      return data
    }],
  },
  fields: [
    { name: "name", type: "text", required: true, maxLength: 120 },
    { name: "place", type: "text", required: true, maxLength: 100 },
    { name: "trade", type: "text", required: true, maxLength: 80 },
    { name: "website", type: "text", required: true, maxLength: 500, validate: (value: unknown) => typeof value === "string" && companyWebsite(value.trim()) ? true : "Enter a valid company website." },
    { name: "domain", type: "text", unique: true, access: generated, admin: { readOnly: true } },
    { name: "nameKey", type: "text", unique: true, access: generated, admin: { hidden: true } },
    { name: "foundOn", type: "text", required: true, index: true, access: { update: () => false }, validate: (value: unknown) => calendarDate(value) || "Enter a valid discovery date." },
    { name: "phone", type: "text", maxLength: 40 },
    { name: "ask", type: "text", maxLength: 320 },
    { name: "why", type: "textarea", maxLength: 1000 },
    { name: "sourceQuote", type: "textarea", maxLength: 1000 },
    { name: "sourceDate", type: "text", maxLength: 72 },
    { name: "doubt", type: "text", maxLength: 320 },
    { name: "status", type: "select", options: ["Queue", "Worked", "Ruled out"], defaultValue: "Queue", required: true },
    { name: "step", type: "number", min: 0, max: 3, defaultValue: 0, required: true },
    { name: "followUpOn", type: "text", index: true, validate: (value: unknown) => !value || calendarDate(value) || "Enter a valid follow-up date." },
    {
      name: "contacts", type: "array",
      fields: [
        { name: "contactedOn", type: "text", required: true, validate: (value: unknown) => calendarDate(value) || "Enter a valid contact date." },
        { name: "outcome", type: "select", required: true, options: leadOutcomes },
        { name: "notes", type: "textarea", maxLength: 1200 },
      ],
    },
  ],
}
