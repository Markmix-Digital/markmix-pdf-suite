import { useState } from 'react'

/** Drag the slider to compare the original (left) with the result (right). */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const [pos, setPos] = useState(50)
  return (
    <div>
      <div className="ba">
        <img src={before} alt="Before" />
        <div className="after" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
          <img src={after} alt="After" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>
        <div className="bar" style={{ left: `calc(${pos}% - 1px)` }} />
        <input type="range" min={0} max={100} value={pos} onChange={e => setPos(+e.target.value)} aria-label="Compare before and after" />
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="status">Before</span><span className="status">After</span></div>
    </div>
  )
}
