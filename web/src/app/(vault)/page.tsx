import { requireSession } from '@/lib/server/auth'
import { loadHome } from '@/components/home/data'
import { HomeMotion } from '@/components/home/HomeMotion'
import { Hero, Panel } from '@/components/home/Hero'
import { Saved, Stats } from '@/components/home/Saved'
import { HomeFoot, Mine } from '@/components/home/Mine'
import { OWNER } from '@/lib/shared/owner-client'

export const metadata = { title: { absolute: OWNER.vaultName } }

// Home: the hero over the painting, the glass panel with the four counts and
// the newest saves, Saved by kind, the stats row, then Mine over the second
// painting. HomeMotion holds both paintings and the page's motion; everything
// inside it is rendered here on the server from one read of the vault.
// /?dials=1 on a local dev server adds the tuning dials for the living painting (components/lab).
export default async function Home({ searchParams }: { searchParams: Promise<{ dials?: string | string[] }> }) {
  await requireSession()
  const dials = process.env.NODE_ENV === 'development' && (await searchParams).dials === '1'
  const data = await loadHome()
  return (
    <HomeMotion dials={dials}>
      <Hero data={data} />
      <div className="wrap">
        <Panel data={data} />
      </div>
      <div className="wrap home-body">
        <Saved data={data} />
        <Stats data={data} />
        <Mine data={data} />
        <HomeFoot />
      </div>
    </HomeMotion>
  )
}
