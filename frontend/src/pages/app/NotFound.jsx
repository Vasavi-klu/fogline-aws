import { Button, EmptyState } from '../../components/ui/index.jsx'

export default function NotFound({ inApp = false }) {
  return (
    <div className="mx-auto max-w-[640px] px-4 py-24">
      <EmptyState title="Page not found" action={<Button variant="primary" to={inApp ? '/app/dashboard' : '/'}>{inApp ? 'Back to dashboard' : 'Back to home'}</Button>}>
        That address does not lead anywhere in FogLine. Check the link or use the menu.
      </EmptyState>
    </div>
  )
}
