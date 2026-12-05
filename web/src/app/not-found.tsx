import { ArrowRight } from 'lucide-react'
import { AuthStage } from '@/components/auth/AuthStage'
import { Button } from '@/components/ui'

export default function NotFound() {
  return (
    <AuthStage>
      <div className="wrap lost">
        <h1 className="lost__title t-page">
          Not in the vault. <span className="dim">It may have been removed, or moved to Mine.</span>
        </h1>
        <Button href="/" icon={ArrowRight}>
          Back to the vault
        </Button>
      </div>
    </AuthStage>
  )
}
