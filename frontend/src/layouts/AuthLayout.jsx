import { Outlet } from 'react-router-dom'
import Brand from '../components/Brand.jsx'
import FogHighwayScene from '../components/FogHighwayScene.jsx'
import { Notice } from '../components/ui/index.jsx'
import { useAuth } from '../state/AuthContext.jsx'

export default function AuthLayout() {
  const { provider } = useAuth()
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(420px,520px)]">
      <div className="relative hidden lg:block">
        <FogHighwayScene />
        <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/20 to-night/40" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 p-10">
          <p className="max-w-[24ch] font-display text-4xl font-medium leading-tight">One calm update to your family, not twenty calls.</p>
        </div>
      </div>
      <div className="flex flex-col bg-night px-5 py-6 sm:px-10">
        <Brand />
        <main id="main" className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          {provider?.isDemo && (
            <Notice tone="warn" title="Demo sign-in" className="mb-6">
              Accounts are stored only in this browser. This is for trying FogLine out, not for real security. An identity provider (Amazon Cognito) can be connected later.
            </Notice>)}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
