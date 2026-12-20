import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="container prose" style={{ textAlign: 'center' }}>
      <h1>Page not found</h1>
      <p>That page doesn't exist.</p>
      <Link className="btn btn-primary" to="/">See all tools</Link>
    </div>
  )
}
