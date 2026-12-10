import { useRef, useState } from 'react'
import { type TabId } from './content'
import { Hero } from './hero/Hero'
import { Sections } from './sections/Sections'

function App() {
  const [activeTab, setActiveTab] = useState<TabId>('projects')
  const sectionsRef = useRef<HTMLElement>(null)

  const scrollToSections = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    sectionsRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <main>
      <Hero
        activeTab={activeTab}
        onTabSelect={(id) => {
          setActiveTab(id)
          scrollToSections()
        }}
      />
      <Sections ref={sectionsRef} activeTab={activeTab} />
    </main>
  )
}

export default App
