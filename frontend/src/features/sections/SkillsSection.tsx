import { skills } from '../../content'
import { TagList } from './TagList'

export function SkillsSection() {
  return (
    <dl className="skills">
      {skills.map((s) => (
        <div key={s.group} className="card">
          <dt>{s.group}</dt>
          <dd>
            <TagList tags={s.items} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
