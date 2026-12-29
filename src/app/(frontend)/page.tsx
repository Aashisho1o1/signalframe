import { headers } from "next/headers"
import { getPayload } from "payload"
import config from "@/payload.config"
import Signalframe from "./Signalframe"

export default async function HomePage() {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  if (user?.collection !== "admins") return <Signalframe />
  const { docs } = await payload.find({
    collection: "leads", user, overrideAccess: false, pagination: false, depth: 0, sort: "-foundOn",
  })
  return <Signalframe savedLeads={docs} today={new Date().toISOString().slice(0, 10)} />
}
