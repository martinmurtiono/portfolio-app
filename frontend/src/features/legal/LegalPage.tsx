import { useEffect, useRef, type ReactNode } from 'react'
import { legal, profile } from '../../content'
import { LEGAL_PAGES, type LegalPageId } from './legalRoute'
import { SiteFooter } from './SiteFooter'
import './legal.css'

const Contact = () => (
  <a href={legal.contact.href} target="_blank" rel="noreferrer">
    {legal.contact.label}
  </a>
)

/** A plain, readable page for the privacy notice or the accessibility statement (/privacy, /accessibility). */
export default function LegalPage({ id }: { id: LegalPageId }) {
  const { title } = LEGAL_PAGES[id]
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = `${title} — ${legal.owner}`
    headingRef.current?.focus()
  }, [title])

  return (
    <div className="legal">
      <a className="legal__skip" href="#legal-content">
        Skip to content
      </a>
      <header className="legal__top">
        <a href="/" className="legal__home">
          <span aria-hidden="true">← </span>
          {profile.firstName} {profile.lastName}
        </a>
      </header>
      <main id="legal-content" className="legal__doc">
        <h1 ref={headingRef} tabIndex={-1}>
          {title}
        </h1>
        <p className="legal__updated">Last updated {legal.updated}</p>
        {id === 'privacy' ? <Privacy /> : <Accessibility />}
      </main>
      <SiteFooter className="legal__footer" current={id} />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Privacy() {
  return (
    <>
      <p className="legal__lead">
        This is {legal.owner}'s personal portfolio site. It has no ads, no analytics and no tracking, and it loads
        nothing from other companies: the fonts, the chatbot's language model and the Android phones of the live demo
        all run on {profile.firstName}'s own server. This notice explains the little the site does with your data.
      </p>

      <Section title="Who runs this site">
        <p>
          {legal.owner}, an individual in {legal.location}, is responsible for this site and the data described here
          (the "controller" under the GDPR). To ask about your data, send <Contact />.
        </p>
      </Section>

      <Section title="What is collected, and why">
        <h3>Visiting any page</h3>
        <p>
          Like every web server, this one sees your IP address, the address you requested, the time and your browser's
          user agent, and writes them to its access log. They are used only to keep the site running and secure (for
          example, to spot abuse). The log has a fixed size and overwrites its oldest entries as it fills.
        </p>

        <h3>Asking the chatbot (the Ask page)</h3>
        <ul>
          <li>
            Your questions are answered on this server by a small language model. They are not sent to any AI company
            or other outside service.
          </li>
          <li>
            The text of each question (its first 200 characters) is written to the chatbot's log with how the answer was
            found, to improve the answers. That log line has no IP address, name or cookie in it, but please don't type
            personal information into the question box.
          </li>
          <li>
            Your last two questions and answers are kept in the server's memory for up to an hour, so follow-up
            questions make sense. "New conversation" clears them straight away.
          </li>
          <li>
            To enforce the daily question limit, the server counts your questions by a random ID in a cookie and by your
            IP address. The IP address is stored only as a keyed hash, which can't be turned back into the address, and
            the counts are deleted the day after.
          </li>
        </ul>

        {/* TODO(linkedin-sign-in): put back with sign-in (backend/src/app.ts), together with the cookie rows,
            Sharing and Legal bases text below.
        <h3>Signing in with LinkedIn (optional)</h3>
        <p>
          Signing in raises your daily question limit. LinkedIn tells this site your name and your LinkedIn member ID.
          The site keeps them only in a signed cookie in your own browser, for up to 30 days, and counts your questions
          by your member ID (deleted the day after). It never posts to LinkedIn or sees your contacts. "Sign out" deletes
          the cookie. What LinkedIn itself does is covered by{' '}
          <a href="https://www.linkedin.com/legal/privacy-policy" target="_blank" rel="noreferrer">
            LinkedIn's privacy policy
          </a>
          .
        </p>
        */}

        <h3>The live Android demo ("Try it out")</h3>
        <p>
          You get a fresh phone of your own. Its screen is streamed to your browser, and your taps and typing go to it.
          The phone, with anything you entered, is deleted when you close the demo, after 10 minutes, or when you leave
          the page. Your IP address is used, in memory only, to give each visitor one phone at a time.
        </p>
      </Section>

      <Section title="Cookies and local storage">
        <p>
          The site sets cookies only when you use a feature that needs them. All of them are first-party, unreadable by
          scripts (httpOnly), and used for nothing else. Because they are strictly necessary for features you ask for,
          they don't need a consent banner.
        </p>
        <div className="legal__table-wrap">
          <table>
            <caption className="visually-hidden">Cookies and local storage used by this site</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">What it's for</th>
                <th scope="col">How long</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">emulator_session</th>
                <td>Connects your browser to your phone in the live demo.</td>
                <td>Until you close the browser</td>
              </tr>
              <tr>
                <th scope="row">chat_visitor</th>
                <td>A random ID for your daily question count and your conversation.</td>
                <td>7 days</td>
              </tr>
              {/* TODO(linkedin-sign-in):
              <tr>
                <th scope="row">linkedin_login</th>
                <td>Protects the LinkedIn sign-in against forged requests.</td>
                <td>10 minutes</td>
              </tr>
              <tr>
                <th scope="row">portfolio_user</th>
                <td>Keeps you signed in with LinkedIn (your name and member ID, signed by the server).</td>
                <td>30 days, or until you sign out</td>
              </tr>
              */}
              <tr>
                <th scope="row">motion (local storage)</th>
                <td>Remembers that you paused the animations. Never sent to the server.</td>
                <td>Until you press Play animations</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Sharing">
        <p>
          Your data is never sold, never shared for advertising, never given to data brokers, and never sent to any
          outside service. Global Privacy Control and Do Not Track signals need no action here: there is no selling or
          sharing to opt out of.
          {/* TODO(linkedin-sign-in): "The only outside service involved is LinkedIn, and only if you choose to sign in." */}
        </p>
      </Section>

      <Section title="Legal bases (visitors in the EU and UK)">
        <p>
          Server logs, daily limits and the one-phone-per-visitor rule rely on legitimate interests: keeping the site
          secure and available. Answering your questions and running your demo phone are the service you asked for.
          {/* TODO(linkedin-sign-in): "LinkedIn sign-in happens only at your request." */}
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          Depending on where you live (for example under the GDPR, the UK GDPR or the California Consumer Privacy Act),
          you can ask to see, correct or delete your personal data, object to its use, or restrict it. Most of what this
          site handles is anonymous or deleted within a day, so there is often nothing left to find, but send{' '}
          <Contact /> and you'll get an answer. You can also complain to your local data protection authority.
        </p>
      </Section>

      <Section title="Children">
        <p>This site is not aimed at children under 13 and doesn't knowingly collect their data.</p>
      </Section>

      <Section title="Security">
        <p>
          Cookies can't be read by scripts and are only sent to this site. IP addresses kept for limits are hashed. Every
          demo phone is isolated from the others and deleted after use.
        </p>
      </Section>

      <Section title="Changes">
        <p>If this notice changes, the date at the top changes with it.</p>
      </Section>
    </>
  )
}

function Accessibility() {
  return (
    <>
      <p className="legal__lead">
        {legal.owner} wants this site to be usable by everyone, whatever their abilities and however they browse. It aims
        to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA.
      </p>

      <Section title="What the site does">
        <ul>
          <li>
            Everything works with a keyboard. Tab moves between links and buttons. The arrow keys, Page Up/Down, Space and
            Home/End move between sections, and any key skips the opening animation.
          </li>
          <li>
            Screen readers get proper headings and landmarks, labels for icons and controls, and an announcement when
            you move to another section. Answers in the chat are read out as they arrive.
          </li>
          <li>
            Animations stop if your system asks for reduced motion. You can also stop them on the site with "Pause
            animations", at the bottom of the home page, the Ask page and this page.
          </li>
          <li>
            Text has strong contrast against the background. The site can be zoomed to 200% or more: on short screens the
            home page scrolls instead of cutting anything off.
          </li>
          <li>The layout adapts to phones, tablets and desktops, in either orientation.</li>
        </ul>
      </Section>

      <Section title="Known limitations">
        <ul>
          <li>
            The live Android demo is a video stream of a real phone, so screen readers can't read what's on its screen,
            and it needs a pointer or touch. The project's description and source code cover what the app does.
          </li>
          <li>
            The chatbot's answers are written by a language model and may contain mistakes. Its resume and the
            Experience section have the facts.
          </li>
        </ul>
      </Section>

      <Section title="How it was checked">
        <p>
          Self-assessed in December 2026, with automated checks (axe-core) on desktop and phone layouts and manual
          testing with a keyboard.
        </p>
      </Section>

      <Section title="Feedback">
        <p>
          If something on this site doesn't work for you, send <Contact />. Say which page and what you were trying to
          do, and {profile.firstName} will reply and try to fix it.
        </p>
      </Section>
    </>
  )
}
